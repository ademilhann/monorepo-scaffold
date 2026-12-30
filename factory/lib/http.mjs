const TIMEOUT = 20_000;

export const requestJson = async (url, { method = "GET", headers = {}, body } = {}) => {
  const response = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json", Accept: "application/json", ...headers },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT),
  });
  const text = await response.text();
  if (!response.ok) throw Object.assign(new Error(`${new URL(url).host} answered ${response.status}`), { status: response.status });
  return text ? JSON.parse(text) : {};
};

export const bearer = (token) => ({ Authorization: `Bearer ${token}` });

export const refusal = (message) => Object.assign(new Error(message), { isRefused: true });
