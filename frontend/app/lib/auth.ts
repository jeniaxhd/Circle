const apiUrl = process.env.NEXT_PUBLIC_API_URL;
let refreshRequest: Promise<string | null> | null = null;
let signingOut = false;

function refreshAccessToken() {
  if (signingOut) return Promise.resolve(null);
  if (!refreshRequest) {
    refreshRequest = fetch(`${apiUrl}/auth/refresh`, {
      method: "POST",
      credentials: "include",
      cache: "no-store",
    })
      .then(async (response) => {
        if (response.status === 401) return null;
        if (!response.ok) throw new Error("Could not restore the session.");

        const { accessToken } = await response.json();
        if (typeof accessToken !== "string" || !accessToken) {
          throw new Error("Invalid session response.");
        }
        if (signingOut) return null;

        sessionStorage.setItem("accessToken", accessToken);
        return accessToken;
      })
      .finally(() => {
        refreshRequest = null;
      });
  }
  return refreshRequest;
}

export async function authenticatedFetch(path: string, init?: RequestInit) {
  if (signingOut) return null;
  const token = sessionStorage.getItem("accessToken") ?? await refreshAccessToken();
  if (!token || signingOut) return null;

  const headers = new Headers(init?.headers);
  const request = (accessToken: string) => {
    headers.set("Authorization", `Bearer ${accessToken}`);
    return fetch(`${apiUrl}${path}`, { ...init, headers });
  };
  const response = await request(token);
  if (response.status !== 401 || init?.signal?.aborted || signingOut) return response;

  let nextToken = sessionStorage.getItem("accessToken");
  if (nextToken === token) {
    sessionStorage.removeItem("accessToken");
    nextToken = null;
  }
  nextToken ??= await refreshAccessToken();
  return nextToken && !signingOut ? request(nextToken) : response;
}

export async function endSession() {
  signingOut = true;
  try {
    await refreshRequest?.catch(() => null);
    const response = await fetch(`${apiUrl}/auth/logout`, {
      method: "POST",
      credentials: "include",
    });
    if (!response.ok) throw new Error("Could not log out. Please try again.");
    sessionStorage.removeItem("accessToken");
  } finally {
    signingOut = false;
  }
}
