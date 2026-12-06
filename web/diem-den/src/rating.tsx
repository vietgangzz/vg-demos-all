import {useEffect, useState} from "react";
import {castVote, myVerification, myVote, setVerification, type Session, type Stats} from "./api";
import {VERIFIED_AT, readinessLabels, readinessSummary, trustLevel, type Place} from "./domain";
import {levelFor, levels, pointRules} from "./levels";
import {Modal} from "./forms";
import {isPartner} from "./partners";

const star = "m12 3 2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.5 6.6 19.5l1.2-6L3.3 9.3l6.1-.7Z";
export function Stars({value, size = 16}: {value: number; size?: number}) {
  return <span className="stars" role="img" aria-label={`${value} trên 5 sao`}>{[1, 2, 3, 4, 5].map(n =>
    <svg key={n} width={size} height={size} viewBox="0 0 24 24" className={n <= value ? "on" : ""}><path d={star} /></svg>)}</span>;
}

/** Compact readiness pill used in lists: ★ 3 · Có điều kiện (22/48). */
export function ReadinessPill({place}: {place: Place}) {
  const summary = readinessSummary(place);
  if (!summary.stars) return <span className="readiness level-0">Chưa có bình chọn</span>;
  return <span className={`readiness level-${summary.stars}`}>{summary.stars} sao · {readinessLabels[summary.stars]}{summary.fromVotes ? ` (${summary.count}/${summary.total})` : ""}</span>;
}
export function TrustChip({place}: {place: Place}) {
  const trust = trustLevel(place);
  return <span className={`trust trust-${trust.tone}`}><i />{trust.short}</span>;
}

export function ReadinessBlock({place, session, onLogin, onChanged}: {place: Place; session: Session | null; onLogin: () => void; onChanged: () => void}) {
  const summary = readinessSummary(place);
  const votes = place.votes ?? [0, 0, 0, 0, 0];
  const max = Math.max(1, ...votes);
  const [mine, setMine] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!session) return;
    let live = true;
    myVote(place.id, session.access_token).then(value => { if (live) setMine(value); }).catch(() => {});
    return () => { live = false; };
  }, [place.id, session]);
  async function vote(stars: number) {
    if (!session) { onLogin(); return; }
    setBusy(true); setError("");
    try { await castVote(place.id, stars, session, mine !== null); setMine(stars); onChanged(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Chưa gửi được bình chọn."); }
    finally { setBusy(false); }
  }
  return <section className="readiness-block" aria-label="Mức sẵn sàng thanh toán thẻ">
    <div className="rb-head">
      <div><p className="eyebrow">Mức sẵn sàng · cộng đồng bình chọn</p>
        {summary.stars ? <><div className="rb-score"><Stars value={summary.stars} size={22} /><b>{summary.stars} sao</b></div>
          <p className="rb-line">{readinessLabels[summary.stars]}{summary.fromVotes ? <> · <b>{summary.count}/{summary.total}</b> người bình chọn mức này</> : summary.byAgreement ? " · mặc định theo thỏa thuận đối tác, chờ cộng đồng bình chọn" : " · chưa có bình chọn của cộng đồng"}</p></>
          : <p className="rb-line">Chưa có bình chọn. Bạn là người đầu tiên?</p>}
      </div>
    </div>
    {summary.total > 0 && <div className="rb-bars">{[5, 4, 3, 2, 1].map(n => <div key={n} className={n === summary.stars ? "top" : ""}><span>{n}★</span><i><b style={{width: `${votes[n - 1] / max * 100}%`}} /></i><em>{votes[n - 1]}</em></div>)}</div>}
    <div className="rb-vote"><p>{session ? (mine ? `Bạn đã chọn ${mine} sao. Bấm để đổi.` : "Theo trải nghiệm của bạn, nơi này thế nào?") : "Đăng nhập để bình chọn (+2 điểm)"}</p>
      <div role="radiogroup" aria-label="Bình chọn mức sẵn sàng">{[1, 2, 3, 4, 5].map(n => <button key={n} type="button" role="radio" aria-checked={mine === n} disabled={busy} className={mine === n ? "is-mine" : ""} onClick={() => vote(n)} title={readinessLabels[n]}>{n}<svg width="13" height="13" viewBox="0 0 24 24"><path d={star} /></svg></button>)}</div>
      <small>1 = không chấp nhận · 5 = rất sẵn sàng</small>
    </div>
    {error && <p className="error" role="alert"><span>{error}</span></p>}
  </section>;
}

export function TrustBlock({place, session, stats, onLogin, onChanged}: {place: Place; session: Session | null; stats: Stats | null; onLogin: () => void; onChanged: () => void}) {
  const trust = trustLevel(place);
  const count = place.verifiers ?? 0;
  const canVerify = Boolean(session && (session.isAdmin || (stats?.level ?? 1) >= 3));
  const [mine, setMine] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!session || !canVerify) return;
    let live = true;
    myVerification(place.id, session.access_token).then(value => { if (live) setMine(value); }).catch(() => {});
    return () => { live = false; };
  }, [place.id, session, canVerify]);
  async function toggle() {
    if (!session) return;
    setBusy(true); setError("");
    try { await setVerification(place.id, !mine, session); setMine(!mine); onChanged(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Chưa cập nhật được xác thực."); }
    finally { setBusy(false); }
  }
  return <section className={`trust-block trust-${trust.tone}`} aria-label="Tính xác thực">
    <div className="tb-head"><span className="trust-dot" /><div><b>{trust.label}</b><small>{trust.detail}</small></div></div>
    {!isPartner(place) && <div className="tb-meter" aria-hidden="true">{Array.from({length: VERIFIED_AT}, (_, i) => <i key={i} className={i < count ? "on" : ""} />)}</div>}
    <p className="tb-legend"><span><i className="g" />Chưa ai xác thực</span><span><i className="a" />1–4 người</span><span><i className="v" />5+ người hoặc đối tác</span></p>
    {session ? (canVerify
      ? <button type="button" className={mine ? "" : "primary"} disabled={busy} onClick={toggle}>{mine ? "Rút lại xác thực của bạn" : "Xác thực điểm này (+5 điểm)"}</button>
      : <p className="small muted">Đạt Lv.3 “Người xác thực” (80 điểm) để xác thực điểm bán. Bạn đang ở Lv.{stats?.level ?? 1}.</p>)
      : <button type="button" onClick={onLogin}>Đăng nhập để tham gia xác thực</button>}
    {error && <p className="error" role="alert"><span>{error}</span></p>}
  </section>;
}

export function LevelChip({stats, onOpen}: {stats: Stats; onOpen: () => void}) {
  const {current} = levelFor(stats.points);
  return <button className={`level-chip lv-${current.level}`} onClick={onOpen} aria-label={`Cấp độ ${current.level}, ${stats.points} điểm. Xem chi tiết`}><b>Lv.{current.level}</b><span>{stats.points} điểm</span></button>;
}

export function LevelDialog({stats, isAdmin, onClose}: {stats: Stats; isAdmin: boolean; onClose: () => void}) {
  const info = levelFor(stats.points);
  return <Modal title="Cấp độ của bạn" onClose={onClose}>
    <div className="lv-hero"><div className={`lv-badge lv-${info.current.level}`}>Lv.{info.current.level}</div>
      <div><b>{info.current.name}{isAdmin ? " · Quản trị viên" : ""}</b><p className="muted small">{stats.points} điểm{info.next ? ` · còn ${info.toNext} điểm lên Lv.${info.next.level} “${info.next.name}”` : " · cấp cao nhất"}</p></div></div>
    <div className="lv-progress" aria-hidden="true"><i style={{width: `${Math.round(info.progress * 100)}%`}} /></div>
    <h3 className="lv-h">Cách kiếm điểm</h3>
    <ul className="lv-rules">{pointRules.map(rule => <li key={rule.text}><b>+{rule.points}</b>{rule.text}</li>)}</ul>
    <h3 className="lv-h">Quyền lợi theo cấp</h3>
    <ol className="lv-list">{levels.map(item => <li key={item.level} className={item.level <= info.current.level ? "reached" : ""}><div><span className={`lv-badge sm lv-${item.level}`}>Lv.{item.level}</span><b>{item.name}</b><small>từ {item.min} điểm</small></div>
      <ul>{item.perks.map(perk => <li key={perk.text}>{perk.text}{!perk.live && <em>sắp ra mắt</em>}</li>)}</ul></li>)}</ol>
  </Modal>;
}
