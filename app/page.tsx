"use client";

import { FormEvent, type CSSProperties, useEffect, useMemo, useRef, useState } from "react";
import {
  fallbackParse,
  haversineDistanceMeters,
  resolveDeliveryWindow,
  type GroupDemand,
  type MatchCandidate,
  type OrderItem,
  type OrderResult,
  type ParseMode,
} from "../lib/order";
import { LOCAL_ANONYMOUS_ID_KEY } from "../lib/local-order-store";

const regions = [
  { id: "seongsu-1ga", name: "성수동", latitude: 37.5446, longitude: 127.0559 },
  { id: "seongsu-2ga", name: "성수2가", latitude: 37.5397, longitude: 127.0562 },
  { id: "jayang-dong", name: "자양동", latitude: 37.5344, longitude: 127.0716 },
];

const deliveries = [
  { value: "오늘 20:00 - 22:00", label: "오늘 20:00~22:00" },
  { value: "내일 18:00 - 20:00", label: "내일 18:00~20:00" },
  { value: "내일 20:00 - 22:00", label: "내일 20:00~22:00" },
];

const money = new Intl.NumberFormat("ko-KR");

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
  const [delivery, setDelivery] = useState("오늘 20:00 - 22:00");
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
  const [liveLocation, setLiveLocation] = useState<{ latitude: number; longitude: number } | null>(null);
  const [locationMode, setLocationMode] = useState<"requesting" | "live" | "demo">("demo");
  const [showRegionList, setShowRegionList] = useState(false);
  const [refreshVersion, setRefreshVersion] = useState(0);
  const restoredRef = useRef(false);

  const itemSummary = useMemo(
    () => items.map((item) => `${item.name} ${item.quantity}${item.unit}`).join(" · "),
    [items],
  );

  function restoreResult(result: OrderResult, nextStep: "matched" | "completed") {
    setMatch(result);
    setGroups(result.groups);
    setRegion(result.regionId);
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
      if (latest.result && latest.status === "confirmed") {
        restoreResult(latest.result, "completed");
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
          setNotice(error instanceof Error ? error.message : "서버 설정을 확인하지 못했습니다.");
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
    if (!region) {
      const timer = window.setTimeout(() => {
        setGroups([]);
        setGroupNotice("지역을 선택하면 실제 공동수요를 확인할 수 있습니다.");
      }, 0);
      return () => window.clearTimeout(timer);
    }
    if (!serverStatus?.databaseConfigured) {
      const timer = window.setTimeout(() => {
        setGroups([]);
        setGroupNotice("Supabase 서버 설정 후 실제 공동수요를 확인할 수 있습니다.");
      }, 0);
      return () => window.clearTimeout(timer);
    }
    const range = resolveDeliveryWindow(delivery);
    const params = new URLSearchParams({ area: region, deliveryStart: range.start, deliveryEnd: range.end });
    let cancelled = false;
    requestJson<{ groups: GroupDemand[] }>(`/api/groups?${params}`)
      .then((payload) => {
        if (!cancelled) {
          setGroups(payload.groups);
          setGroupNotice("");
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setGroups([]);
          setGroupNotice(error instanceof Error ? error.message : "공동수요를 불러오지 못했습니다.");
        }
      });
    return () => { cancelled = true; };
  }, [delivery, region, refreshVersion, serverStatus?.databaseConfigured]);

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
        ? "OPENAI_API_KEY가 설정되지 않았습니다."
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

  function useCurrentLocation() {
    if (!navigator.geolocation) {
      setLocationMode("demo");
      setShowRegionList(true);
      setNotice("현재 위치를 사용할 수 없어 직접 지역 선택을 열었습니다.");
      return;
    }
    setLocationMode("requesting");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        const location = { latitude: coords.latitude, longitude: coords.longitude };
        const nearest = regions.reduce((best, candidate) => (
          haversineDistanceMeters(location, candidate) < haversineDistanceMeters(location, best) ? candidate : best
        ));
        setLiveLocation(location);
        setLocationMode("live");
        setRegion(nearest.id);
        setShowRegionList(false);
        setNotice(`현재 위치와 가장 가까운 지원 지역인 ${nearest.name}을 선택했습니다.`);
      },
      () => {
        setLiveLocation(null);
        setLocationMode("demo");
        setShowRegionList(true);
        setNotice("위치 권한을 사용할 수 없어 직접 지역 선택을 열었습니다.");
      },
      { enableHighAccuracy: false, timeout: 6000, maximumAge: 300_000 },
    );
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
    if (!items.length || items.some((item) => !item.name.trim() || item.quantity <= 0)) {
      setNotice("상품명과 수량을 확인해 주세요.");
      return;
    }
    setLoading(true);
    setNotice("");
    try {
      const now = new Date();
      const range = resolveDeliveryWindow(delivery, now);
      const demoLocation = regions.find((candidate) => candidate.id === region) ?? regions[0];
      const orderLocation = liveLocation ?? demoLocation;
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
          items,
        }),
      });
      setMatch(payload.result);
      setGroups(payload.result.groups);
      setStep("matched");
      setRefreshVersion((version) => version + 1);
      setNotice("주문 초안을 DB에 저장하고 현재 공동수요로 자동 매칭했습니다. 결과 확인 후 최종 확정해 주세요.");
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
      setNotice("주문 상태와 최종 매칭 결과를 DB에 저장했습니다.");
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
      setNotice("주문을 취소하고 DB 공동수요를 다시 계산했습니다.");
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
      const result = order.result ?? await fetchOrderResult(order.orderNumber);
      setDelivery(deliveryWindowForHistory(order));
      restoreResult(result, order.status === "confirmed" ? "completed" : "matched");
      setNotice("");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "주문 결과를 불러오지 못했습니다.");
    }
  }

  function resetBrowserIdentity() {
    if (!window.confirm("이 브라우저의 익명 사용자 ID를 새로 만들까요? 기존 DB 주문은 삭제되지 않지만 이 브라우저의 내 주문 목록에서 더 이상 보이지 않습니다.")) return;
    const nextUserId = crypto.randomUUID();
    window.localStorage.setItem(LOCAL_ANONYMOUS_ID_KEY, nextUserId);
    setAnonymousId(nextUserId);
    setUserOrders([]);
    setGroups([]);
    setMatch(null);
    setItems([]);
    setStep("input");
    restoredRef.current = true;
    setRefreshVersion((version) => version + 1);
    setNotice("브라우저 익명 사용자 ID를 새로 발급했습니다. DB의 기존 주문은 삭제하지 않았습니다.");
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
          <p>우리 동네 주문과 함께 모아 가장 알맞은 마트를 찾아드려요.</p>
          <span className={`status-chip ${serverStatus?.databaseConfigured ? "database" : "warning"}`}>
            {serverStatus?.databaseConfigured ? "Supabase DB 모드" : "DB 설정 필요"}
          </span>
        </div>

        <div className="order-card">
          {step === "input" && (
            <form onSubmit={analyzeOrder}>
              <label className="sr-only" htmlFor="order-text">사고 싶은 재료와 수량</label>
              <div className="textarea-wrap">
                <textarea id="order-text" value={text} onChange={(event) => setText(event.target.value)} placeholder="예) 양파 500g이랑 감자 2개 필요해요" maxLength={500} />
              </div>
              <div className="quick-examples" aria-label="자주 쓰는 주문 예시">
                {["양파 500g", "계란 6개", "감자 1kg"].map((example) => (
                  <button type="button" key={example} onClick={() => setText(example)}>{example}</button>
                ))}
              </div>
              <div className="location-picker">
                <div className="location-summary"><span>주문 지역</span><strong>{regions.find((candidate) => candidate.id === region)?.name ?? "지역을 선택해주세요"}</strong></div>
                <div className="location-actions">
                  <button type="button" onClick={useCurrentLocation} disabled={locationMode === "requesting"}>{locationMode === "requesting" ? "위치 확인 중…" : "현재 위치 사용"}</button>
                  <button type="button" onClick={() => setShowRegionList((visible) => !visible)}>직접 지역 선택</button>
                </div>
                {showRegionList && (
                  <div className="region-list" aria-label="서울 주요 지역">
                    <span>서울 주요 지역</span>
                    {regions.map((option) => <button type="button" className={region === option.id ? "selected" : ""} key={option.id} onClick={() => { setRegion(option.id); setLiveLocation(null); setLocationMode("demo"); setShowRegionList(false); setNotice(""); }}>{option.name}</button>)}
                  </div>
                )}
              </div>
              <div className="two-fields delivery-field">
                <label><span className="sr-only">배송 시간</span><div className="select-wrap"><select aria-label="배송 시간" value={delivery} onChange={(event) => setDelivery(event.target.value)}>{deliveries.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></div></label>
              </div>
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
              <div className="button-row"><button type="button" className="secondary-button" onClick={() => setStep("input")}>다시 입력</button><button type="button" className="primary-button" disabled={loading} onClick={saveAndMatchOrder}>{loading ? "DB 저장·매칭 중…" : "공동수요 저장 후 자동매칭"}<span>→</span></button></div>
            </div>
          )}

          {step === "history" && (
            <div className="history-panel">
              <div className="review-title">
                <div><span>Supabase 저장 내역</span><h3>내 주문</h3></div>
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
              ) : <p className="notice">이 브라우저 UUID로 저장된 DB 주문이 아직 없습니다.</p>}
              {notice && <p className="notice">{notice}</p>}
              <div className="history-footer">
                <button className="secondary-button" type="button" onClick={() => setStep("input")}>주문 화면으로</button>
                <button className="danger-link" type="button" onClick={resetBrowserIdentity}>브라우저 UUID 재발급</button>
              </div>
            </div>
          )}

          {(step === "matched" || step === "completed") && match && (
            <div className="match-panel">
              <div className="success-mark">{step === "completed" ? "✓" : match.selectedMart ? "딱" : "!"}</div>
              <span className="match-kicker">{step === "completed" ? "DB 주문 확정 완료" : "DB 공동수요·규칙 계산 결과"}</span>
              <h3>{step === "completed" ? "주문이 완료됐어요" : match.selectedMart ? "조건을 충족한 최저가 마트를 찾았어요" : "조건을 충족한 마트가 없어요"}</h3>
              <p>{match.selectionReason}</p>

              {match.selectedMart && (
                <div className="matched-mart">
                  <div className="mart-symbol">딱</div>
                  <div><span>실제 조건 검증 통과</span><strong>{match.selectedMart.name}</strong><small>선택 지역 기준 {formatDistance(match.selectedMart.distanceMeters)} · 참여 주문 {match.participantCount}건</small></div>
                  <div className="saving"><span>공동주문 총액</span><b>{formatMoney(match.groupTotal)}</b></div>
                </div>
              )}

              <CoordinateMap key={match.orderId} result={match} locationMode={locationMode} />

              <div className="receipt">
                {match.personalItems.map((item, index) => (
                  <div key={`${item.name}-${index}`}><span>{item.name} {item.quantity}{item.unit}</span><b>{formatMoney(item.estimatedPrice)}</b></div>
                ))}
                <div><span>내 상품금액</span><b>{formatMoney(match.personalProductTotal)}</b></div>
                <div><span>내 공동 배송비</span><b>{formatMoney(match.personalDeliveryFee)}</b></div>
                <div className="receipt-total"><span>내 최종 예상금액</span><strong>{formatMoney(match.personalTotal)}</strong></div>
              </div>

              <div className="delivery-note"><i>●</i><div><span>공동배송 예정</span><strong>{match.deliveryLabel}</strong></div></div>
              <div className="candidate-heading"><strong>마트별 실제 조건 비교</strong><span>DB 가격·재고·배송조건 기준</span></div>
              <div className="item-list">
                {match.candidates.map((candidate) => (
                  <div className="candidate-card" key={candidate.martId}>
                    <div className="candidate-main">
                      <span className={`candidate-badge ${candidate.eligible ? "eligible" : "excluded"}`}>{candidate.eligible ? "통과" : "제외"}</span>
                      <div><strong>{candidate.martName}</strong><small>{formatDistance(candidate.distanceMeters)}</small></div>
                      <b>{formatMoney(candidate.groupTotal)}</b>
                    </div>
                    <div className="condition-grid">
                      <Condition label="2km" passed={candidate.withinRadius} />
                      <Condition label="재고" passed={candidate.inventoryOk} />
                      <Condition label="소분" passed={candidate.splitOk} />
                      <Condition label="지역배송" passed={candidate.deliveryRegionOk} />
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
                <button className="primary-button" type="button" onClick={resetOrder}>새 주문 시작하기<span>↻</span></button>
              )}
              <small className="order-id">주문번호 {match.orderId} · 상태 {step === "completed" ? "confirmed" : "pending"}</small>
            </div>
          )}
        </div>
      </section>

      <section className="groups-section" id="groups">
        <div className="section-heading"><h2>우리 동네에서 모이는 중</h2></div>
        {groups.length ? (
          <div className="group-grid">
            {groups.slice(0, 4).map((group) => (
              <article className="group-card" key={`${group.productId ?? group.productName}-${group.baseUnit}`}>
                <div className="group-card-head"><span className="food-icon" aria-hidden="true">{foodEmoji(group.productName)}</span><div><h3>{group.productName}</h3><span>{regions.find((option) => option.id === region)?.name} · 참여 {group.orderCount}건</span></div></div>
                <div className="progress-label"><span>{formatDemand(group.currentQuantity, group.baseUnit)} 중 {group.targetQuantity === null ? "목표 미설정" : formatDemand(group.targetQuantity, group.baseUnit)}</span><b>{group.progressPercent === null ? "-" : `${group.progressPercent}%`}</b></div>
                <div className="progress"><i style={{ width: `${group.progressPercent ?? 0}%` }} /></div>
                <div className="delivery-time"><span>배송시간</span><strong>{deliveries.find((option) => option.value === delivery)?.label ?? delivery}</strong></div>
              </article>
            ))}
          </div>
        ) : <p className="notice">{groupNotice || "선택한 지역과 실제 배송시간에 모인 DB 주문이 아직 없습니다."}</p>}
      </section>
    </main>
  );
}

function CoordinateMap({ result, locationMode }: { result: OrderResult; locationMode: "requesting" | "live" | "demo" }) {
  const user = result.userLocation;
  const [focusedMartId, setFocusedMartId] = useState<string | number | null>(result.selectedMart?.id ?? null);
  if (!user) return <p className="notice">사용자 기준 좌표가 없어 지도를 표시할 수 없습니다.</p>;
  const focusedMart = result.candidates.find((candidate) => candidate.martId === focusedMartId) ?? null;
  return (
    <section className="coordinate-map" aria-label="반경 2km 마트 자동 매칭 지도">
      <div className="map-header"><div><strong>반경 2km 매칭 지도</strong><span>{locationMode === "live" ? "현재 위치" : locationMode === "requesting" ? "위치 확인 중 · 지역 기준 좌표 사용" : "지역 기준 데모 위치"} · 실제 매칭 결과</span></div><small>북 ↑</small></div>
      <div className="map-canvas">
        <div className="radius-circle"><span>2km</span></div>
        <div className="user-marker" aria-label="사용자 기준 위치"><i>나</i><span>기준 위치</span></div>
        {result.candidates.map((candidate) => {
          if (candidate.latitude === null || candidate.longitude === null) return null;
          const style = candidateMapPosition(candidate, user);
          const winner = result.selectedMart?.id === candidate.martId;
          return (
            <button type="button" aria-pressed={focusedMartId === candidate.martId} aria-label={`${candidate.martName} 상세 보기`} onClick={() => setFocusedMartId(candidate.martId)} className={`map-mart ${winner ? "winner" : candidate.eligible ? "eligible" : "excluded"}`} style={style} key={candidate.martId}>
              <i>{winner ? "★" : candidate.eligible ? "✓" : "×"}</i>
              <span>{candidate.martName}<small>{formatDistance(candidate.distanceMeters)} · {formatMoney(candidate.groupTotal)}</small></span>
            </button>
          );
        })}
      </div>
      {focusedMart && (
        <div className="map-detail" role="status">
          <strong>{focusedMart.martName}</strong>
          <span>{formatDistance(focusedMart.distanceMeters)} · {formatMoney(focusedMart.groupTotal)}</span>
          <b>{result.selectedMart?.id === focusedMart.martId ? "최종 선정" : focusedMart.eligible ? "조건 통과 후보" : `제외 · ${focusedMart.exclusionReasons.join(" · ")}`}</b>
        </div>
      )}
      <div className="map-legend"><span><i className="winner" />최종 매칭</span><span><i className="eligible" />조건 통과</span><span><i className="excluded" />조건 제외</span></div>
    </section>
  );
}

function Condition({ label, passed }: { label: string; passed: boolean }) {
  return <span className={passed ? "passed" : "failed"}>{passed ? "✓" : "×"} {label}</span>;
}

function candidateMapPosition(candidate: MatchCandidate, user: { latitude: number; longitude: number }): CSSProperties {
  const latitude = candidate.latitude ?? user.latitude;
  const longitude = candidate.longitude ?? user.longitude;
  const xKm = (longitude - user.longitude) * 111.32 * Math.cos(user.latitude * Math.PI / 180);
  const yKm = (latitude - user.latitude) * 111.32;
  const clamp = (value: number) => Math.max(6, Math.min(94, value));
  return { left: `${clamp(50 + (xKm / 2.4) * 50)}%`, top: `${clamp(50 - (yKm / 2.4) * 50)}%` };
}

function formatDemand(quantity: number, unit: GroupDemand["baseUnit"]) {
  if (unit === "g" && quantity >= 1000) return `${Math.round(quantity / 100) / 10}kg`;
  return `${quantity}${unit}`;
}

function formatMoney(value: number | null) {
  return value === null ? "계산 불가" : `${money.format(value)}원`;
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
