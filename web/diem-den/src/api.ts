import {readinessSummary, validatePlace, type Place, type PlaceDraft, type VoteCounts} from "./domain";

const projectUrl = (process.env.PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "");
const publicKey = process.env.PUBLIC_SUPABASE_KEY ?? "";
export const configured = Boolean(projectUrl && publicKey);
export type Session = {access_token: string; expires_at: number; isAdmin: boolean; user: {id: string; email?: string}};

const authMessages: Record<string, string> = {
  invalid_credentials: "Email hoặc mật khẩu chưa đúng. Bạn kiểm tra lại giúp mình nhé.",
  email_not_confirmed: "Email này chưa được xác nhận. Hãy mở email xác nhận (xem cả thư rác) rồi đăng nhập lại.",
  user_already_exists: "Email này đã có tài khoản. Bạn thử đăng nhập nhé.",
  email_exists: "Email này đã có tài khoản. Bạn thử đăng nhập nhé.",
  weak_password: "Mật khẩu chưa đủ mạnh. Hãy dùng ít nhất 10 ký tự, gồm chữ và số.",
  validation_failed: "Email hoặc mật khẩu chưa đúng định dạng. Bạn kiểm tra lại nhé.",
  email_address_invalid: "Địa chỉ email này chưa hợp lệ. Bạn thử email khác nhé.",
  signup_disabled: "Hiện chưa mở đăng ký tài khoản mới.",
  over_request_rate_limit: "Bạn thao tác hơi nhanh. Đợi một chút rồi thử lại nhé.",
  over_email_send_rate_limit: "Hệ thống đang giới hạn số email gửi đi. Bạn thử lại sau ít phút nhé.",
};

export async function request<T>(path: string, token?: string, init: RequestInit = {}): Promise<T> {
  if (!configured) throw new Error("Bản thử nghiệm chưa được kết nối dữ liệu. Vui lòng liên hệ người thiết lập.");
  let response: Response;
  try {
    response = await fetch(`${projectUrl}${path}`, {
      ...init, signal: AbortSignal.timeout(15000),
      headers: {apikey: publicKey, ...(token ? {Authorization: `Bearer ${token}`} : {}),
        "Content-Type": "application/json", ...init.headers},
    });
  } catch { throw new Error("Không thể kết nối. Vui lòng kiểm tra mạng và thử lại."); }
  if (!response.ok) {
    if (response.status === 429) throw new Error("Bạn thao tác quá nhanh. Vui lòng đợi một chút rồi thử lại.");
    if (response.status === 409) throw new Error("Thông tin đã tồn tại. Mỗi ngày trải nghiệm, bạn chỉ gửi một review cho cùng điểm bán.");
    if (response.status === 400 || response.status === 422) {
      const detail = await response.json().catch(() => null) as {message?: string; msg?: string; error_code?: string} | null;
      if (detail?.message === "Daily review limit reached") throw new Error("Bạn đã gửi đủ 10 review trong 24 giờ. Hãy quay lại vào ngày mai nhé.");
      const friendly = authMessages[detail?.error_code ?? ""];
      if (friendly) throw new Error(friendly);
    }
    if (response.status === 401) throw new Error("Phiên đăng nhập đã hết hạn. Bạn vui lòng đăng nhập lại nhé.");
    if (response.status === 403) throw new Error("Tài khoản không có quyền thực hiện thao tác này.");
    throw new Error("Có trục trặc nhỏ ở phía máy chủ. Bạn thử lại sau ít phút nhé.");
  }
  if (response.status === 204 || response.headers.get("content-length") === "0") return undefined as T;
  const text = await response.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

export async function signIn(email: string, password: string): Promise<Session> {
  const result = await request<{access_token: string; expires_in: number; user: Session["user"]}>(
    "/auth/v1/token?grant_type=password", undefined, {method: "POST", body: JSON.stringify({email, password})});
  const admins = await request<{user_id: string}[]>(`/rest/v1/admins?select=user_id&user_id=eq.${encodeURIComponent(result.user.id)}`, result.access_token);
  return {...result, isAdmin: admins.length > 0, expires_at: Date.now() + result.expires_in * 1000};
}

export async function signUp(email: string, password: string): Promise<void> {
  await request("/auth/v1/signup", undefined, {method: "POST", body: JSON.stringify({email, password})});
}

export async function signOut(token: string): Promise<void> {
  await request<void>("/auth/v1/logout", token, {method: "POST"});
}

export async function listPlaces(token?: string): Promise<Place[]> {
  const [places, votes, verified] = await Promise.all([
    request<Place[]>("/rest/v1/places?select=*&order=created_at.desc&limit=500", token),
    request<{place_id: string; v1: number; v2: number; v3: number; v4: number; v5: number}[]>("/rest/v1/place_readiness_summary?select=*&limit=1000", token).catch(() => []),
    request<{place_id: string; verifiers: number}[]>("/rest/v1/place_verification_counts?select=*&limit=1000", token).catch(() => []),
  ]);
  const voteById = new Map(votes.map(row => [row.place_id, [row.v1, row.v2, row.v3, row.v4, row.v5] as VoteCounts]));
  const verifiersById = new Map(verified.map(row => [row.place_id, row.verifiers]));
  return places.map(place => {
    const merged: Place = {...place, base_readiness: place.readiness, votes: voteById.get(place.id), verifiers: verifiersById.get(place.id) ?? 0};
    return {...merged, readiness: readinessSummary(merged).stars};
  });
}

export type Stats = {points: number; level: number};
export async function myStats(token: string): Promise<Stats> {
  const rows = await request<Stats[]>("/rest/v1/rpc/my_stats", token, {method: "POST", body: "{}"});
  return rows[0] ?? {points: 0, level: 1};
}
export async function myVote(placeId: string, token: string): Promise<number | null> {
  const rows = await request<{stars: number}[]>(`/rest/v1/readiness_votes?select=stars&place_id=eq.${encodeURIComponent(placeId)}`, token);
  return rows[0]?.stars ?? null;
}
export async function castVote(placeId: string, stars: number, session: Session, hasVote: boolean): Promise<void> {
  const patch = () => request(`/rest/v1/readiness_votes?place_id=eq.${encodeURIComponent(placeId)}&user_id=eq.${encodeURIComponent(session.user.id)}`, session.access_token, {
    method: "PATCH", headers: {Prefer: "return=minimal"}, body: JSON.stringify({stars})});
  if (hasVote) { await patch(); return; }
  try {
    await request("/rest/v1/readiness_votes", session.access_token, {method: "POST", headers: {Prefer: "return=minimal"}, body: JSON.stringify({place_id: placeId, user_id: session.user.id, stars})});
  } catch (cause) {
    // A vote may already exist if our cached copy was stale; changing it is the intended outcome.
    if (cause instanceof Error && cause.message.startsWith("Thông tin đã tồn tại")) await patch(); else throw cause;
  }
}
export async function myVerification(placeId: string, token: string): Promise<boolean> {
  return (await request<unknown[]>(`/rest/v1/verifications?select=place_id&place_id=eq.${encodeURIComponent(placeId)}`, token)).length > 0;
}
export async function setVerification(placeId: string, on: boolean, session: Session): Promise<void> {
  if (on) await request("/rest/v1/verifications", session.access_token, {method: "POST", headers: {Prefer: "return=minimal"}, body: JSON.stringify({place_id: placeId, user_id: session.user.id})});
  else await request(`/rest/v1/verifications?place_id=eq.${encodeURIComponent(placeId)}&user_id=eq.${encodeURIComponent(session.user.id)}`, session.access_token, {method: "DELETE"});
}

export async function savePlace(draft: PlaceDraft, token: string, id?: string): Promise<Place> {
  const validation = validatePlace(draft);
  if (validation) throw new Error(validation);
  const rows = await request<Place[]>(`/rest/v1/places${id ? `?id=eq.${encodeURIComponent(id)}` : ""}`, token, {
    method: id ? "PATCH" : "POST", headers: {Prefer: "return=representation"}, body: JSON.stringify(draft),
  });
  if (!rows.length) throw new Error("Không lưu được địa điểm. Quyền quản trị có thể đã thay đổi.");
  return rows[0];
}
