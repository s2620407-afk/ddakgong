"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import {
  fallbackParse,
  resolveDeliveryWindow,
  type DeliveryHub,
  type GroupDemand,
  type OrderItem,
  type OrderResult,
  type ParseMode,
} from "../lib/order";
import { LOCAL_ANONYMOUS_ID_KEY } from "../lib/local-order-store";
import { estimateDeliveryRoute } from "../lib/dijkstra";
import { NATIONWIDE_REGIONS, REGION_PROVINCES, searchNationwideRegions } from "../lib/regions";
import { LeafletMap } from "./components/leaflet-map";

const regions = NATIONWIDE_REGIONS;

const deliveries = [
  { value: "내일 05:00 - 08:00", option: "05:00-08:00", label: "새벽 배송", badge: "새벽", icon: "🌙", description: "05:00~08:00 · 이른 아침 문 앞 도착" },
  { value: "내일 09:00 - 12:00", option: "09:00-12:00", label: "오전 배송", badge: "오전", icon: "☀️", description: "09:00~12:00 · 오전 중 공동배송" },
  { value: "내일 13:00 - 18:00", option: "13:00-18:00", label: "오후 배송", badge: "오후", icon: "🌤️", description: "13:00~18:00 · 오후 시간 공동배송" },
];

const money = new Intl.NumberFormat("ko-KR");

const foodCategories = [
  { name: "채소", items: [{ name: "양파", order: "양파 500g" }, { name: "감자", order: "감자 1kg" }, { name: "토마토", order: "토마토 500g" }] },
  { name: "과일", items: [{ name: "사과", order: "사과 4개" }, { name: "바나나", order: "바나나 2개" }, { name: "딸기", order: "딸기 1팩" }] },
  { name: "육류", items: [{ name: "닭가슴살", order: "닭가슴살 500g" }, { name: "돼지고기", order: "돼지고기 500g" }] },
  { name: "유제품", items: [{ name: "우유", order: "우유 1팩" }, { name: "요거트", order: "요거트 2팩" }, { name: "달걀", order: "달걀 6개" }] },
  { name: "곡물·면", items: [{ name: "쌀", order: "쌀 1봉" }, { name: "라면", order: "라면 5봉" }] },
  { name: "기타", items: [{ name: "대파", order: "대파 1봉" }, { name: "두부", order: "두부 1팩" }] },
];

type ServerStatus = {
  databaseConfigured: boolean;
  aiConfigured: boolean;
  dataMode: "database" | "unconfigured";
  mapMode: "coordinate";
};

type OrderHistoryEntry = {
  orderNumber: string;
  status: "pending" | "confirmed" | "cancelled";
  area: string;
  deliverySlot: string;
  deliveryLabel: string;
  createdAt: string;
  items: Array<{ productName: string; quantity: number; unit: OrderItem["unit"] }>;
  martName: string | null;
  result: OrderResult | null;
};

export default function Home() {
  const [text, setText] = useState("");
  const [region, setRegion] = useState("");
  const [delivery, setDelivery] = useState("내일 13:00 - 18:00");
  const [items, setItems] = useState<OrderItem[]>([]);
  const [groups, setGroups] = useState<GroupDemand[]>([]);
  const [step, setStep] = useState<"input" | "review" | "matched" | "completed" | "history">("input");
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState("");
  const [groupNotice, setGroupNotice] = useState("");
  const [match, setMatch] = useState<OrderResult | null>(null);
  const [parseMode, setParseMode] = useState<ParseMode>("direct");
  const [anonymousId, setAnonymousId] = useState("");
  const [userOrders, setUserOrders] = useState<OrderHistoryEntry[]>([]);
  const [serverStatus, setServerStatus] = useState<ServerStatus | null>(null);
  const [province, setProvince] = useState("");
  const [district, setDistrict] = useState("");
  const [regionSearch, setRegionSearch] = useState("");
  const [locationPickerOpen, setLocationPickerOpen] = useState(true);
  const [deliveryHubs, setDeliveryHubs] = useState<DeliveryHub[]>([]);
  const [deliveryHubId, setDeliveryHubId] = useState("");
  const [deliveryHubNotice, setDeliveryHubNotice] = useState("지역과 시간대를 선택하면 공동배송 수령지를 확인할 수 있습니다.");
  const [deliveryDestination, setDeliveryDestination] = useState("");
  const [foodCategory, setFoodCategory] = useState(foodCategories[0].name);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [groupsUpdatedAt, setGroupsUpdatedAt] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const restoredRef = useRef(false);

  const itemSummary = useMemo(
    () => items.map((item) => `${item.name} ${item.quantity}${item.unit}`).join(" · "),
    [items],
  );
  const visibleRegions = useMemo(() => {
    return regionSearch.trim() ? searchNationwideRegions(regionSearch).slice(0, 8) : [];
  }, [regionSearch]);
  const districtRegions = useMemo(() => regions.filter((candidate) => candidate.level === "시군구" && candidate.province === province), [province]);
  const livingRegions = useMemo(() => {
    if (!district) return [];
    const districtCenter = districtRegions.find((candidate) => candidate.district === district);
    return [
      ...(districtCenter ? [districtCenter] : []),
      ...regions.filter((candidate) => candidate.level === "생활권" && candidate.province === province && candidate.district === district),
    ];
  }, [district, districtRegions, province]);
  const selectedRegion = useMemo(() => regions.find((candidate) => candidate.id === region) ?? null, [region]);
  const selectedDeliveryHub = useMemo(() => deliveryHubs.find((hub) => hub.id === deliveryHubId) ?? match?.deliveryHub ?? null, [deliveryHubId, deliveryHubs, match?.deliveryHub]);
  const visibleGroups = useMemo(() => groups.filter((group) => !group.closesAt || remainingSeconds(group.closesAt, nowMs) >= 0).slice(0, 8), [groups, nowMs]);

  function restoreResult(result: OrderResult, nextStep: "matched" | "completed") {
    setMatch(result);
    setGroups(result.groups);
    setRegion(result.regionId);
    const restoredRegion = regions.find((candidate) => candidate.id === result.regionId);
    setProvince(restoredRegion?.province ?? "");
    setDistrict(restoredRegion?.district ?? "");
    setDeliveryHubId(result.deliveryHub?.id ?? "");
    setDeliveryDestination(result.deliveryDestination ?? "");
    setLocationPickerOpen(false);
    setStep(nextStep);
  }

  async function fetchOrderResult(orderNumber: string) {
    const params = new URLSearchParams({ anonymousId, orderNumber });
    const payload = await requestJson<{ result: OrderResult }>(`/api/orders?${params}`);
    return payload.result;
  }

  async function loadOrderHistory(restoreLatest: boolean) {
    try {
      const params = new URLSearchParams({ anonymousId });
      const payload = await requestJson<{ orders: OrderHistoryEntry[] }>(`/api/orders?${params}`);
      setUserOrders(payload.orders);
      if (!restoreLatest || restoredRef.current) return;
      restoredRef.current = true;
      const latest = payload.orders.find((order) => order.status !== "cancelled");
      if (!latest) return;
      setDelivery(deliveryWindowForHistory(latest));
      if (latest.status === "confirmed") {
        const result = await fetchOrderResult(latest.orderNumber);
        restoreResult(result, "completed");
      } else if (latest.status === "pending") {
        const result = await fetchOrderResult(latest.orderNumber);
        restoreResult(result, "matched");
      }
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "주문 내역을 불러오지 못했습니다.");
    }
  }

  useEffect(() => {
    let userId = window.localStorage.getItem(LOCAL_ANONYMOUS_ID_KEY);
    if (!userId) {
      userId = crypto.randomUUID();
      window.localStorage.setItem(LOCAL_ANONYMOUS_ID_KEY, userId);
    }
    const timer = window.setTimeout(() => setAnonymousId(userId), 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    let cancelled = false;
    requestJson<ServerStatus>("/api/config")
      .then((status) => { if (!cancelled) setServerStatus(status); })
      .catch((error) => {
        if (!cancelled) {
          setServerStatus({ databaseConfigured: false, aiConfigured: false, dataMode: "unconfigured", mapMode: "coordinate" });
          setNotice(error instanceof Error ? error.message : "서비스 상태를 확인하지 못했습니다.");
        }
      });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!anonymousId || !serverStatus?.databaseConfigured) return;
    void loadOrderHistory(!restoredRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anonymousId, refreshVersion, serverStatus?.databaseConfigured]);

  useEffect(() => {
    if (!region || !serverStatus?.databaseConfigured) {
      const timer = window.setTimeout(() => {
        setDeliveryHubs([]);
        setDeliveryHubNotice(region ? "공동배송 수령지를 불러올 준비가 필요합니다." : "지역과 시간대를 선택하면 공동배송 수령지를 확인할 수 있습니다.");
      }, 0);
      return () => window.clearTimeout(timer);
    }
    const deliveryOption = deliveries.find((option) => option.value === delivery)?.option ?? "";
    let cancelled = false;
    const params = new URLSearchParams({ regionId: region, deliveryOption });
    requestJson<{ hubs: DeliveryHub[] }>(`/api/delivery-hubs?${params}`)
      .then((payload) => {
        if (cancelled) return;
        setDeliveryHubs(payload.hubs);
        setDeliveryHubNotice(payload.hubs.length ? "" : "이 지역에서는 현재 선택할 수 있는 공동배송 수령지가 없습니다.");
        setDeliveryHubId((current) => payload.hubs.some((hub) => hub.id === current) ? current : "");
      })
      .catch((error) => {
        if (!cancelled) {
          setDeliveryHubs([]);
          setDeliveryHubId("");
          setDeliveryHubNotice(error instanceof Error ? error.message : "공동배송 수령지를 불러오지 못했습니다.");
        }
      });
    return () => { cancelled = true; };
  }, [delivery, refreshVersion, region, serverStatus?.databaseConfigured]);

  useEffect(() => {
    if (!serverStatus?.databaseConfigured) {
      const timer = window.setTimeout(() => {
        setGroups([]);
        setGroupNotice("공동구매 현황을 불러올 준비가 필요합니다. 잠시 후 다시 확인해 주세요.");
      }, 0);
      return () => window.clearTimeout(timer);
    }
    const params = new URLSearchParams({ scope: "live" });
    if (region) params.set("area", region);
    if (deliveryHubId) params.set("deliveryHubId", deliveryHubId);
    const selectedOption = deliveries.find((option) => option.value === delivery)?.option;
    if (region && selectedOption) params.set("deliveryOption", selectedOption);
    let cancelled = false;
    const loadGroups = () => requestJson<{ groups: GroupDemand[] }>(`/api/groups?${params}`)
      .then((payload) => {
        if (!cancelled) {
          setGroups(payload.groups);
          setGroupsUpdatedAt(Date.now());
          setGroupNotice(payload.groups.length ? "" : "현재 모집 중인 주문이 없습니다.");
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setGroups([]);
          setGroupNotice(error instanceof Error ? error.message : "공동구매 현황을 불러오지 못했습니다.");
        }
      });
    void loadGroups();
    const interval = window.setInterval(() => void loadGroups(), 5_000);
    return () => { cancelled = true; window.clearInterval(interval); };
  }, [delivery, deliveryHubId, region, refreshVersion, serverStatus?.databaseConfigured]);

  useEffect(() => {
    const interval = window.setInterval(() => setNowMs(Date.now()), 1_000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    function handleStorage(event: StorageEvent) {
      if (event.key === LOCAL_ANONYMOUS_ID_KEY && event.newValue) {
        setAnonymousId(event.newValue);
        restoredRef.current = true;
        setRefreshVersion((version) => version + 1);
      }
    }
    window.addEventListener("storage", handleStorage);
    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  async function analyzeOrder(event?: FormEvent) {
    event?.preventDefault();
    if (!region) {
      setNotice("지역을 선택해주세요.");
      return;
    }
    if (!text.trim()) {
      setNotice("필요한 식재료와 수량을 입력해 주세요.");
      return;
    }
    if (!deliveryHubId) {
      setNotice("공동배송 수령지를 선택해 주세요.");
      return;
    }
    setLoading(true);
    setNotice("");
    try {
      const payload = await requestJson<{ items: OrderItem[]; parseMode: ParseMode }>("/api/parse-order", {
        method: "POST",
        body: JSON.stringify({ text }),
      });
      setItems(payload.items.length ? payload.items : fallbackParse(text));
      setParseMode(payload.items.length ? "openai" : "direct");
      setNotice(payload.items.length
        ? "OpenAI가 품목을 정리했습니다. 주문 전 상품명, 수량, 단위를 직접 확인해 주세요."
        : "AI가 품목을 찾지 못해 직접 입력 모드로 열었습니다.");
    } catch (error) {
      setItems(fallbackParse(text));
      setParseMode("direct");
      const reason = error instanceof ApiError && error.code === "OPENAI_NOT_CONFIGURED"
        ? "AI 주문 정리 기능이 아직 준비되지 않았습니다."
        : "AI 변환을 완료하지 못했습니다.";
      setNotice(`${reason} 로컬 규칙 결과를 열었으니 직접 확인·수정해 주세요.`);
    } finally {
      setStep("review");
      setLoading(false);
    }
  }

  function updateItem(id: string, field: "name" | "quantity" | "unit", value: string) {
    setItems((current) => current.map((item) => item.id === id
      ? { ...item, [field]: field === "quantity" ? Math.max(0, Number(value)) : value }
      : item) as OrderItem[]);
    setParseMode("direct");
  }

  function appendQuickFood(orderText: string) {
    setText((current) => current.trim() ? `${current.trim()}, ${orderText}` : orderText);
  }

  function selectSearchRegion(option: (typeof regions)[number]) {
    setProvince(option.province);
    setDistrict(option.district);
    setRegionSearch("");
    if (option.level === "시도") {
      setDistrict("");
      setRegion("");
      setDeliveryHubId("");
      setDeliveryDestination("");
      setLocationPickerOpen(true);
      return;
    }
    setRegion(option.id);
    setDeliveryHubId("");
    setDeliveryDestination("");
    setLocationPickerOpen(false);
    setNotice("");
  }

  async function saveAndMatchOrder() {
    if (!anonymousId) {
      setNotice("사용자 식별값을 준비하고 있습니다. 잠시 후 다시 시도해 주세요.");
      return;
    }
    if (!region) {
      setNotice("지역을 선택해주세요.");
      return;
    }
    if (!deliveryHubId) {
      setNotice("공동배송 수령지를 선택해 주세요.");
      return;
    }
    if (!items.length || items.some((item) => !item.name.trim() || item.quantity <= 0)) {
      setNotice("상품명과 수량을 확인해 주세요.");
      return;
    }
    setLoading(true);
    setNotice("");
    try {
      const now = new Date();
      const range = resolveDeliveryWindow(delivery, now);
      const orderLocation = regions.find((candidate) => candidate.id === region);
      if (!orderLocation) throw new Error("지역을 선택해주세요.");
      if (Date.parse(range.start) <= now.getTime()) throw new Error("이미 시작된 배송시간입니다. 다른 시간을 선택해 주세요.");
      const payload = await requestJson<{ result: OrderResult }>("/api/orders", {
        method: "POST",
        body: JSON.stringify({
          anonymousId,
          regionId: region,
          deliveryWindow: delivery,
          deliveryStart: range.start,
          deliveryEnd: range.end,
          latitude: orderLocation.latitude,
          longitude: orderLocation.longitude,
          deliveryHubId,
          deliveryDestination,
          items,
        }),
      });
      setMatch(payload.result);
      setGroups(payload.result.groups);
      setStep("matched");
      setRefreshVersion((version) => version + 1);
      setNotice("주문을 접수하고 현재 공동수요로 자동 매칭했습니다. 결과 확인 후 최종 확정해 주세요.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "주문 저장과 자동 매칭을 완료하지 못했습니다.");
    } finally {
      setLoading(false);
    }
  }

  async function finalizeOrder() {
    if (!match?.selectedMart) {
      setNotice("확정할 수 있는 자동 매칭 마트가 없습니다.");
      return;
    }
    setLoading(true);
    setNotice("");
    try {
      const payload = await requestJson<{ result: OrderResult }>("/api/orders", {
        method: "PATCH",
        body: JSON.stringify({ action: "confirm", anonymousId, orderNumber: match.orderId }),
      });
      setMatch(payload.result);
      setGroups(payload.result.groups);
      setStep("completed");
      setRefreshVersion((version) => version + 1);
      setNotice("주문 확정과 최종 매칭을 안전하게 저장했습니다.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "주문을 최종 확정하지 못했습니다.");
    } finally {
      setLoading(false);
    }
  }

  async function cancelOrder(orderNumber: string) {
    if (!window.confirm(`${orderNumber} 주문을 취소할까요? 공동수요에서 즉시 제외됩니다.`)) return;
    setLoading(true);
    try {
      await requestJson("/api/orders", {
        method: "PATCH",
        body: JSON.stringify({ action: "cancel", anonymousId, orderNumber }),
      });
      if (match?.orderId === orderNumber) setMatch(null);
      setStep("history");
      setNotice("주문을 취소하고 공동수요를 다시 계산했습니다.");
      setRefreshVersion((version) => version + 1);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "주문을 취소하지 못했습니다.");
    } finally {
      setLoading(false);
    }
  }

  async function showSavedOrder(order: OrderHistoryEntry) {
    if (order.status === "cancelled") return;
    try {
      const result = await fetchOrderResult(order.orderNumber);
      setDelivery(deliveryWindowForHistory(order));
      restoreResult(result, order.status === "confirmed" ? "completed" : "matched");
      setNotice("");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "주문 결과를 불러오지 못했습니다.");
    }
  }

  function resetBrowserIdentity() {
    if (!window.confirm("이 기기의 주문 기록 연결을 새로 시작할까요? 기존 주문은 삭제되지 않지만 이 기기의 내 주문 목록에서는 보이지 않게 됩니다.")) return;
    const nextUserId = crypto.randomUUID();
    window.localStorage.setItem(LOCAL_ANONYMOUS_ID_KEY, nextUserId);
    setAnonymousId(nextUserId);
    setUserOrders([]);
    setGroups([]);
    setMatch(null);
    setItems([]);
    setDeliveryHubId("");
    setDeliveryDestination("");
    setStep("input");
    restoredRef.current = true;
    setRefreshVersion((version) => version + 1);
    setNotice("이 기기의 주문 기록 연결을 새로 시작했습니다. 기존 주문은 삭제되지 않았습니다.");
  }

  function resetOrder() {
    setStep("input");
    setItems([]);
    setMatch(null);
    setNotice("");
  }

  return (
    <main id="top">
      <header className="site-header">
        <div className="header-inner">
          <a className="brand" href="#top" aria-label="딱공 홈">
            <span className="brand-icon" aria-hidden="true">🛒</span>
            <span className="brand-word">딱공</span>
          </a>
          <button className="profile-button" aria-label="내 주문 보기" onClick={() => { setStep("history"); setNotice(""); }}>
            <span>내 주문</span>
          </button>
        </div>
      </header>

      <section className="order-section" id="order">
        <div className="intro-copy">
          <h1>오늘 필요한 만큼만 담아보세요</h1>
          <p>기숙사와 대학가 주문을 한곳으로 모아 배송비를 줄여요.</p>
        </div>

        <div className="order-card">
          {step === "input" && (
            <form onSubmit={analyzeOrder}>
              <label className="sr-only" htmlFor="order-text">사고 싶은 재료와 수량</label>
              <div className="textarea-wrap">
                <textarea id="order-text" value={text} onChange={(event) => setText(event.target.value)} placeholder="예) 양파 500g이랑 감자 2개 필요해요" maxLength={500} />
              </div>
              <div className="food-picker" aria-label="식품 빠른 선택">
                <div className="food-category-tabs">
                  {foodCategories.map((category) => <button type="button" className={foodCategory === category.name ? "selected" : ""} key={category.name} onClick={() => setFoodCategory(category.name)}>{category.name}</button>)}
                </div>
                <div className="quick-examples">
                  {foodCategories.find((category) => category.name === foodCategory)?.items.map((item) => (
                    <button type="button" key={item.name} onClick={() => appendQuickFood(item.order)}>＋ {item.name}</button>
                  ))}
                </div>
              </div>
              <div className="location-picker">
                <div className="location-summary"><span>{selectedRegion ? "선택 지역" : "배송받을 지역을 선택해주세요"}</span>{selectedRegion && <strong>{regionTrail(selectedRegion)}</strong>}{selectedRegion && <button type="button" onClick={() => setLocationPickerOpen(true)}>지역 다시 선택</button>}</div>
                <label className="region-search"><span>지역 검색</span><input type="search" value={regionSearch} onChange={(event) => { setRegionSearch(event.target.value); setLocationPickerOpen(true); }} placeholder="잠실, 송파, 강릉, 해운대 검색" /></label>
                {regionSearch.trim() && (
                  <div className="region-search-results" aria-label="지역 검색 결과">
                    {visibleRegions.length ? visibleRegions.map((option) => <button type="button" key={option.id} onClick={() => selectSearchRegion(option)}><em>{option.level}</em><span>{regionTrail(option)}</span></button>) : <small>일치하는 지역이 없습니다.</small>}
                  </div>
                )}
                {locationPickerOpen && !regionSearch.trim() && (
                  <div className="region-columns" aria-label="3단계 전국 지역 선택">
                    <RegionColumn title="1. 시·도 선택" items={REGION_PROVINCES.map((name) => ({ id: name, label: name }))} selectedId={province} onSelect={(value) => { setProvince(value); setDistrict(""); setRegion(""); setDeliveryHubId(""); }} />
                    <RegionColumn title="2. 시·군·구 선택" emptyText="시·도를 먼저 선택하세요" items={districtRegions.map((option) => ({ id: option.district, label: option.district }))} selectedId={district} onSelect={(value) => { setDistrict(value); setRegion(""); setDeliveryHubId(""); }} />
                    <RegionColumn title="3. 읍·면·동 / 생활권 선택" emptyText="시·군·구를 먼저 선택하세요" items={livingRegions.map((option) => ({ id: option.id, label: option.level === "생활권" ? regionLeafName(option) : `${option.district} 전체` }))} selectedId={region} onSelect={(value) => { setRegion(value); setDeliveryHubId(""); setDeliveryDestination(""); setLocationPickerOpen(false); setNotice(""); }} />
                  </div>
                )}
                {selectedRegion && <LeafletMap compact center={{ latitude: selectedDeliveryHub?.latitude ?? selectedRegion.latitude, longitude: selectedDeliveryHub?.longitude ?? selectedRegion.longitude }} regionName={selectedDeliveryHub?.name ?? regionTrail(selectedRegion)} />}
              </div>
              <div className="timeslot-section">
                <div className="timeslot-heading"><strong>공동배송 시간대</strong><span>같은 지역과 같은 배송 시간대의 주문끼리 묶입니다</span></div>
                <div className="timeslot-picker" role="radiogroup" aria-label="공동배송 시간대">
                  {deliveries.map((option) => { const unavailable = Boolean(selectedDeliveryHub && !selectedDeliveryHub.deliverySlots.includes(option.option)); return <button type="button" role="radio" aria-checked={delivery === option.value} disabled={unavailable} title={unavailable ? "이 수령지에서는 현재 선택할 수 없는 시간대입니다" : undefined} className={delivery === option.value ? "selected" : ""} key={option.value} onClick={() => setDelivery(option.value)}><i>{option.icon}</i><span><b>{option.label}</b><small>{unavailable ? "이 수령지에서는 현재 선택할 수 없는 시간대입니다" : option.description}</small></span><em>{option.badge}</em></button>; })}
                </div>
              </div>
              <section className="hub-picker" aria-label="공동배송 수령지 선택">
                <div className="hub-picker-heading"><div><strong>공동배송 수령지</strong><span>기숙사·학교·동네 수령지에서 함께 받아요</span></div><em>{deliveryBadge(delivery)} 배송</em></div>
                {deliveryHubs.length ? <div className="hub-list">{deliveryHubs.map((hub) => <button type="button" className={deliveryHubId === hub.id ? "selected" : ""} aria-pressed={deliveryHubId === hub.id} key={hub.id} onClick={() => { setDeliveryHubId(hub.id); setDeliveryDestination(""); setNotice(""); }}><i>{deliveryHubId === hub.id ? "✓" : hubTypeIcon(hub.hubType)}</i><span><strong>{hub.name}</strong><small>{hubTypeLabel(hub.hubType)} · {hub.addressLabel}</small><em>{deliveryBadge(delivery)} 배송 · 현재 {hub.currentOrderCount}건</em></span></button>)}</div> : <p className="notice">{deliveryHubNotice}</p>}
                {selectedDeliveryHub?.name === "직접 입력한 배송지" && <label className="custom-destination"><span>상세 공동수령 위치</span><input value={deliveryDestination} onChange={(event) => setDeliveryDestination(event.target.value)} placeholder="예) OO원룸 1층 공동택배함" maxLength={120} /></label>}
              </section>
              {notice && <p className="notice">{notice}</p>}
              <button className="primary-button" disabled={loading} type="submit">{loading ? "주문을 정리하고 있어요…" : "주문 정리하기"}</button>
            </form>
          )}

          {step === "review" && (
            <div className="review-panel">
              <div className="review-title">
                <div><span>{parseMode === "openai" ? "OpenAI 구조화 결과" : "직접 확인 모드"}</span><h3>품목과 수량을 확인해 주세요</h3></div>
                <span className="status-chip">{parseMode === "openai" ? "AI 정리" : "직접 입력"}</span>
              </div>
              <div className="item-list">
                {items.map((item, index) => (
                  <div className="item-row" key={item.id}>
                    <span className="item-index">{index + 1}</span>
                    <label><span>상품명</span><input value={item.name} onChange={(event) => updateItem(item.id, "name", event.target.value)} /></label>
                    <label className="quantity-input"><span>수량</span><input type="number" min="0" step="any" value={item.quantity} onChange={(event) => updateItem(item.id, "quantity", event.target.value)} /></label>
                    <label className="unit-input"><span>단위</span><select value={item.unit} onChange={(event) => updateItem(item.id, "unit", event.target.value)}><option>g</option><option>kg</option><option>개</option><option>봉</option><option>팩</option></select></label>
                    <button type="button" className="delete-button" aria-label={`${item.name} 삭제`} onClick={() => { setItems((current) => current.filter((candidate) => candidate.id !== item.id)); setParseMode("direct"); }}>×</button>
                  </div>
                ))}
              </div>
              <button type="button" className="add-item" onClick={() => { setItems((current) => [...current, { id: crypto.randomUUID(), name: "", quantity: 1, unit: "개" }]); setParseMode("direct"); }}>＋ 품목 추가</button>
              <div className="review-summary"><span>주문 요약</span><strong>{itemSummary}</strong></div>
              {notice && <p className="notice">{notice}</p>}
              <div className="button-row"><button type="button" className="secondary-button" onClick={() => setStep("input")}>다시 입력</button><button type="button" className="primary-button" disabled={loading} onClick={saveAndMatchOrder}>{loading ? "주문 접수·매칭 중…" : "공동수요에 참여하고 자동매칭"}<span>→</span></button></div>
            </div>
          )}

          {step === "history" && (
            <div className="history-panel">
              <div className="review-title">
                <div><span>저장된 주문 내역</span><h3>내 주문</h3></div>
                <span className="status-chip">{userOrders.length}건</span>
              </div>
              {userOrders.length ? (
                <div className="history-list">
                  {userOrders.map((order) => (
                    <article className="history-order" key={order.orderNumber}>
                      <div className="history-order-head">
                        <div><span className={`order-status ${order.status !== "cancelled" ? "active" : ""}`}>{orderStatusLabel(order.status)}</span><strong>{regions.find((candidate) => candidate.id === order.area)?.name ?? order.area}</strong></div>
                        <time dateTime={order.createdAt}>{order.deliveryLabel}</time>
                      </div>
                      <p>{order.items.map((item) => `${item.productName} ${item.quantity}${item.unit}`).join(" · ")}</p>
                      <small>{order.orderNumber}{order.martName ? ` · ${order.martName}` : ""}</small>
                      <div className="history-actions">
                        <button type="button" onClick={() => showSavedOrder(order)} disabled={order.status === "cancelled"}>결과 보기</button>
                        {order.status !== "cancelled" && <button type="button" className="cancel-button" disabled={loading} onClick={() => cancelOrder(order.orderNumber)}>주문 취소</button>}
                      </div>
                    </article>
                  ))}
                </div>
              ) : <p className="notice">아직 저장된 주문이 없습니다.</p>}
              {notice && <p className="notice">{notice}</p>}
              <div className="history-footer">
                <button className="secondary-button" type="button" onClick={() => setStep("input")}>주문 화면으로</button>
                <button className="danger-link" type="button" onClick={resetBrowserIdentity}>이 기기 주문 기록 새로 시작</button>
              </div>
            </div>
          )}

          {(step === "matched" || step === "completed") && match && (
            <div className="match-panel">
              <div className="success-mark">{step === "completed" ? "✓" : match.selectedMart ? "딱" : "!"}</div>
              <span className="match-kicker">{step === "completed" ? "주문 확정 완료" : "공동구매 조건 확인 결과"}</span>
              <h3>{step === "completed" ? "주문이 완료됐어요" : match.selectedMart ? "조건을 충족한 최저가 마트를 찾았어요" : "조건을 충족한 마트가 없어요"}</h3>
              <p>{match.selectionReason}</p>

              {match.selectedMart && (
                <div className="matched-mart">
                  <div className="mart-symbol">딱</div>
                  <div><span>배송 조건 확인 완료</span><strong>{match.selectedMart.name}</strong><small>{match.deliveryHub?.name ?? match.regionName}까지 {formatDistance(match.selectedMart.distanceMeters)} · 함께 배송 {match.deliveryHub?.currentOrderCount ?? match.participantCount}건</small></div>
                  <div className="saving"><span>내 예상 결제금액</span><b>{formatMoney(match.personalTotal)}</b></div>
                </div>
              )}

              <CoordinateMap key={match.orderId} result={match} />

              <div className="receipt">
                {match.personalItems.map((item, index) => (
                  <div key={`${item.name}-${index}`}><span>{item.name} {item.quantity}{item.unit}</span><b>{formatMoney(item.estimatedPrice)}</b></div>
                ))}
                <div><span>내 상품금액</span><b>{formatMoney(match.personalProductTotal)}</b></div>
                <div><span>내 공동 배송비</span><b>{formatMoney(match.personalDeliveryFee)}</b></div>
                <div className="receipt-total"><span>내 최종 예상금액</span><strong>{formatMoney(match.personalTotal)}</strong></div>
              </div>

              {match.deliveryHub && <div className="hub-receipt"><span>{hubTypeIcon(match.deliveryHub.hubType)}</span><div><small>공동배송 수령지</small><strong>{match.deliveryHub.name}</strong><p>{match.deliveryDestination || match.deliveryHub.addressLabel}</p><em>{match.deliveryHub.name}으로 공동배송됩니다.</em></div><b>함께 배송 {match.deliveryHub.currentOrderCount}건</b></div>}
              <div className="delivery-note"><i>●</i><div><span>예상 도착 시간</span><strong>{match.deliveryLabel}</strong></div></div>
              {step === "completed" && (
                <div className="order-timeline" aria-label="주문 진행 상태">
                  {["주문 접수", "공동수요 결합", "마트 매칭 완료", "마트 확인 대기", "배송 예정"].map((label, index) => <div className={index < 3 ? "done" : "upcoming"} key={label}><i>{index < 3 ? "✓" : index + 1}</i><span>{label}</span><small>{index < 3 ? "완료" : "예정"}</small></div>)}
                </div>
              )}
              <div className="candidate-heading"><strong>마트별 조건 비교</strong><span>가격·재고·배송조건 기준</span></div>
              <div className="item-list">
                {match.candidates.map((candidate) => (
                  <div className="candidate-card" key={candidate.martId}>
                    <div className="candidate-main">
                      <span className={`candidate-badge ${candidate.eligible ? "eligible" : "excluded"}`}>{candidate.eligible ? candidateComparisonTag(match, candidate.martId) : "제외"}</span>
                      <div><strong>{candidate.martName}</strong><small>{formatDistance(candidate.distanceMeters)}</small></div>
                      <b>공동 합계 {formatMoney(candidate.groupTotal)}</b>
                    </div>
                    <div className="candidate-costs"><span>공동 상품 {formatMoney(candidate.groupProductTotal)}</span><span>공동 배송 {formatMoney(candidate.deliveryFee)}</span><strong>공동 합계 {formatMoney(candidate.groupTotal)}</strong></div>
                    <div className="condition-grid">
                      <Condition label="2km" passed={candidate.withinRadius} />
                      <Condition label="재고" passed={candidate.inventoryOk} />
                      <Condition label="소분" passed={candidate.splitOk} />
                      <Condition label="지역배송" passed={candidate.deliveryRegionOk} />
                      <Condition label="수령지배송" passed={candidate.deliveryHubOk} />
                      <Condition label="시간배송" passed={candidate.deliveryTimeOk} />
                    </div>
                    {!candidate.eligible && <p>{candidate.exclusionReasons.join(" · ")}</p>}
                  </div>
                ))}
              </div>
              {notice && <p className="notice">{notice}</p>}
              {step === "matched" ? (
                <div className="button-row final-actions">
                  <button className="secondary-button" type="button" disabled={loading} onClick={() => cancelOrder(match.orderId)}>주문 취소</button>
                  <button className="primary-button" type="button" disabled={loading || !match.selectedMart} onClick={finalizeOrder}>{loading ? "최종 조건 재확인 중…" : "이 조건으로 주문 확정"}<span>→</span></button>
                </div>
              ) : (
                <div className="completion-actions">
                  <button className="secondary-button" type="button" onClick={() => setStep("history")}>내 주문 보기</button>
                  <button className="secondary-button" type="button" onClick={() => document.getElementById("groups")?.scrollIntoView({ behavior: "smooth" })}>우리 동네 공동구매 더 보기</button>
                  <button className="primary-button" type="button" onClick={resetOrder}>새 주문하기<span>↻</span></button>
                </div>
              )}
              <small className="order-id">주문번호 {match.orderId} · 상태 {step === "completed" ? "confirmed" : "pending"}</small>
            </div>
          )}
        </div>
      </section>

      <section className="groups-section" id="groups">
        <div className="section-heading"><div><h2>{region ? "우리 동네에서 모이는 중" : "지금 모이는 공동배송"}</h2><p>{region ? "선택한 지역과 가까운 공동수령지의 주문이에요" : "여러 지역에서 함께 주문을 모으고 있어요"}</p></div>{groupsUpdatedAt && <span>방금 업데이트 · {Math.max(0, Math.floor((nowMs - groupsUpdatedAt) / 1000))}초 전</span>}</div>
        {visibleGroups.length ? (
          <div className="group-grid">
            {visibleGroups.map((group) => { const seconds = remainingSeconds(group.closesAt ?? group.deadline, nowMs); const urgent = seconds > 0 && seconds <= 600; return (
              <article className="group-card" key={`${group.area ?? region}-${group.deliveryHubId ?? "all"}-${group.productId ?? group.productName}-${group.baseUnit}-${group.deliverySlot ?? "slot"}`}>
                <div className="group-card-head"><span className="food-icon" aria-hidden="true">{foodEmoji(group.productName)}</span><div><div className="group-badges"><em>{foodCategoryFor(group.productName)}</em><b>{deliveryOptionBadge(group.deliveryOption) || deliveryBadge(delivery)} 배송</b>{urgent && <strong>마감 임박</strong>}</div><h3>{group.productName}</h3><span>{group.regionName ?? selectedRegion?.name ?? "공동배송 지역"}</span><small>{group.hubName ?? selectedDeliveryHub?.name ?? "생활권 공동수령지"}</small></div></div>
                <div className="participant-row"><span>현재 참여 <b>{group.orderCount}명</b></span><span>목표 <b>{group.targetParticipants ?? "-"}명</b></span></div>
                <div className="progress-label"><span>현재 {formatDemand(group.currentQuantity, group.baseUnit)} · 목표 {group.targetQuantity === null ? "확인 중" : formatDemand(group.targetQuantity, group.baseUnit)}</span><b>{group.progressPercent === null ? "-" : `${group.progressPercent}%`}</b></div>
                <div className="progress"><i style={{ width: `${group.progressPercent ?? 0}%` }} /></div>
                <div className="group-meta"><span className={urgent ? "urgent" : ""}>{seconds <= 0 ? "모집 마감" : `마감까지 ${formatCountdown(seconds)}`}</span><span>예상 절약 <strong>{group.estimatedSavings === null || group.estimatedSavings === undefined ? "매칭 후 계산" : formatMoney(group.estimatedSavings)}</strong></span></div>
              </article>
            ); })}
          </div>
        ) : <p className="notice">{groupNotice || "현재 모집 중인 주문이 없습니다."}</p>}
      </section>
    </main>
  );
}

function CoordinateMap({ result }: { result: OrderResult }) {
  const user = result.userLocation;
  const [focusedMartId, setFocusedMartId] = useState<string | number | null>(result.selectedMart?.id ?? null);
  if (!user) return <p className="notice">사용자 기준 좌표가 없어 지도를 표시할 수 없습니다.</p>;
  const focusedMart = result.candidates.find((candidate) => candidate.martId === focusedMartId) ?? null;
  const selectedCandidate = result.candidates.find((candidate) => candidate.martId === result.selectedMart?.id) ?? null;
  const deliveryRoute = selectedCandidate && selectedCandidate.latitude !== null && selectedCandidate.longitude !== null
    ? estimateDeliveryRoute({ mart: { latitude: selectedCandidate.latitude, longitude: selectedCandidate.longitude }, hub: user, orderCount: result.participantCount })
    : null;
  return (
    <section className="coordinate-map" aria-label="반경 2km 마트 자동 매칭 지도">
      <LeafletMap center={user} regionName={result.deliveryHub?.name ?? result.regionName} candidates={result.candidates} selectedMartId={result.selectedMart?.id} onCandidateFocus={setFocusedMartId} />
      {focusedMart && (
        <div className="map-detail" role="status">
          <strong>{focusedMart.martName}</strong>
          <span>{formatDistance(focusedMart.distanceMeters)}</span>
          <div><span>상품금액 <b>{formatMoney(focusedMart.groupProductTotal)}</b></span><span>배송비 <b>{formatMoney(focusedMart.deliveryFee)}</b></span><span>최종 예상금액 <b>{formatMoney(focusedMart.groupTotal)}</b></span></div>
          <p>{result.selectedMart?.id === focusedMart.martId ? `최종 선정 · ${result.selectionReason}` : focusedMart.eligible ? "조건을 통과한 비교 후보입니다." : `제외 · ${focusedMart.exclusionReasons.join(" · ")}`}</p>
        </div>
      )}
      {deliveryRoute && (
        <div className="route-summary">
          <div><strong>다익스트라 기반 예상 최단거리</strong><b>약 {deliveryRoute.distanceKm.toFixed(2)}km · 약 {deliveryRoute.durationMinutes}분</b></div>
          <p>예상 경로 · {deliveryRoute.path.join(" → ")}</p>
          <small>좌표 간 거리로 계산한 예상값이며 실제 도로 내비게이션 경로가 아닙니다.</small>
        </div>
      )}
      <div className="map-legend"><span><i className="winner" />최종 매칭</span><span><i className="eligible" />조건 통과</span><span><i className="excluded" />조건 제외</span></div>
    </section>
  );
}

function Condition({ label, passed }: { label: string; passed: boolean }) {
  return <span className={passed ? "passed" : "failed"}>{passed ? "✓" : "×"} {label}</span>;
}

function RegionColumn({ title, items, selectedId, onSelect, emptyText = "선택 항목이 없습니다" }: { title: string; items: Array<{ id: string; label: string }>; selectedId: string; onSelect: (id: string) => void; emptyText?: string }) {
  return <section className="region-column"><strong>{title}</strong><div>{items.length ? items.map((item) => <button type="button" className={selectedId === item.id ? "selected" : ""} aria-pressed={selectedId === item.id} key={item.id} onClick={() => onSelect(item.id)}><span>{item.label}</span><i>{selectedId === item.id ? "✓" : "›"}</i></button>) : <small>{emptyText}</small>}</div></section>;
}

function regionLeafName(option: (typeof regions)[number]) {
  return option.aliases.find((alias) => /[동읍면]$/.test(alias)) ?? option.name.split("·").at(-1)?.trim() ?? option.district;
}

function regionTrail(option: (typeof regions)[number]) {
  if (option.level === "시도") return option.province;
  if (option.level === "시군구") return `${option.province} > ${option.district} > ${option.district} 전체`;
  return `${option.province} > ${option.district} > ${regionLeafName(option)}`;
}

function formatDemand(quantity: number, unit: GroupDemand["baseUnit"]) {
  if (unit === "g" && quantity >= 1000) return `${Math.round(quantity / 100) / 10}kg`;
  return `${quantity}${unit}`;
}

function formatMoney(value: number | null) {
  return value === null ? "계산 불가" : `${money.format(value)}원`;
}

function remainingSeconds(value: string | null | undefined, nowMs: number) {
  if (!value) return 0;
  const timestamp = new Date(value).getTime();
  return Number.isFinite(timestamp) ? Math.max(0, Math.floor((timestamp - nowMs) / 1000)) : 0;
}

function formatCountdown(seconds: number) {
  const safe = Math.max(0, seconds);
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const remainder = safe % 60;
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}:${String(remainder).padStart(2, "0")}`;
}

function deliveryOptionBadge(option?: string) {
  if (option === "05:00-08:00") return "새벽";
  if (option === "09:00-12:00") return "오전";
  if (option === "13:00-18:00") return "오후";
  return "";
}

function formatDistance(value: number | null) {
  if (value === null) return "거리 계산 불가";
  return value >= 1000 ? `${(value / 1000).toFixed(1)}km` : `${value}m`;
}

function foodEmoji(name: string) {
  if (name.includes("양파")) return "🧅";
  if (name.includes("감자")) return "🥔";
  if (name.includes("계란") || name.includes("달걀")) return "🥚";
  if (name.includes("사과")) return "🍎";
  if (name.includes("우유")) return "🥛";
  return "🛒";
}

function foodCategoryFor(name: string) {
  if (/사과|바나나|딸기/.test(name)) return "과일";
  if (/양파|감자|토마토|대파/.test(name)) return "채소";
  if (/계란|달걀|우유|요거트/.test(name)) return "달걀·유제품";
  if (/돼지고기|닭가슴살/.test(name)) return "육류";
  if (/쌀|라면/.test(name)) return "곡물";
  return "기타";
}

function deliveryBadge(value: string) {
  return deliveries.find((option) => option.value === value)?.badge ?? "공동";
}

function hubTypeLabel(type: DeliveryHub["hubType"]) {
  return type === "dormitory" ? "기숙사" : type === "campus" ? "캠퍼스" : type === "apartment" ? "아파트" : "생활권";
}

function hubTypeIcon(type: DeliveryHub["hubType"]) {
  return type === "dormitory" ? "🏠" : type === "campus" ? "🎓" : type === "apartment" ? "🏢" : "📦";
}

function candidateComparisonTag(result: OrderResult, martId: string | number) {
  if (result.selectedMart?.id === martId) return "최저 총액";
  const closest = result.candidates.filter((candidate) => candidate.eligible && candidate.distanceMeters !== null)
    .sort((left, right) => (left.distanceMeters ?? Number.MAX_SAFE_INTEGER) - (right.distanceMeters ?? Number.MAX_SAFE_INTEGER))[0];
  return closest?.martId === martId ? "가장 가까움" : "통과";
}

function orderStatusLabel(status: OrderHistoryEntry["status"]) {
  if (status === "confirmed") return "주문 확정";
  if (status === "cancelled") return "취소됨";
  return "확정 대기";
}

function deliveryWindowForHistory(order: OrderHistoryEntry) {
  const [startIso, endIso] = order.deliverySlot.split("/");
  const start = new Date(startIso);
  const end = new Date(endIso);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const slotDay = new Date(start);
  slotDay.setHours(0, 0, 0, 0);
  const offset = Math.round((slotDay.getTime() - today.getTime()) / 86_400_000);
  const prefix = offset === 0 ? "오늘" : "내일";
  const hhmm = (date: Date) => `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
  return `${prefix} ${hhmm(start)} - ${hhmm(end)}`;
}

class ApiError extends Error {
  code: string;

  constructor(message: string, code: string) {
    super(message);
    this.code = code;
  }
}

async function requestJson<T = unknown>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
  });
  const payload = await response.json().catch(() => null) as { error?: string; code?: string } | null;
  if (!response.ok) throw new ApiError(payload?.error ?? `요청에 실패했습니다 (${response.status}).`, payload?.code ?? "REQUEST_FAILED");
  return payload as T;
}
