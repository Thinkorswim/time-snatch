import { User, type PlanType } from "../models/User.ts";
import { syncAll } from "@/lib/sync.ts";
import { hasApiPermission } from "@/lib/permissions";

const BASE_URL = "https://api.groundedmomentum.com";

export interface AuthResponse {
  user?: {
    email: string;
    emailVerified: boolean;
    authToken: string;
    extensionsPlus?: boolean;
    planType?: PlanType | null;
  };
  message?: string;
}

export interface UserData {
  data: {
    email: string;
    emailVerified: boolean;
    authToken: string;
    extensionsPlus: boolean;
    planType?: PlanType | null;
  };
}

// Generic API request helper
interface ApiRequestOptions {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  body?: Record<string, unknown>;
  authToken?: string;
  credentials?: RequestCredentials;
}

class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

const apiRequest = async <T>(
  endpoint: string,
  options: ApiRequestOptions = {},
  errorMessage: string
): Promise<T> => {
  const { method = "POST", body, authToken } = options;

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };

  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }

  const response = await fetch(`${BASE_URL}${endpoint}`, {
    method,
    headers,
    ...(body && { body: JSON.stringify(body) }),
  });

  if (!response.ok) {
    // Gateway errors can come back as HTML, so don't rely on a JSON body.
    const errorData = await response.json().catch(() => null);
    throw new ApiError(errorData?.message || errorMessage, response.status);
  }

  return await response.json();
};

export const signUpRequest = (email: string, password: string): Promise<AuthResponse> =>
  apiRequest("/api/auth/sign-up/email", { body: { email, password } }, "Registration failed");

export const signInRequest = (email: string, password: string): Promise<AuthResponse> =>
  apiRequest("/api/auth/sign-in/email", { body: { email, password } }, "Login failed");

// Trigger sync for Pro users after login (non-blocking)
export const triggerSyncForProUser = (authToken: string, hasExtensionsPlus: boolean): void => {
  if (hasExtensionsPlus && authToken) {
    // Run sync in background, don't await
    syncAll(authToken).catch((err) => {
      console.error("Background sync failed:", err);
    });
  }
};

export const forgotPasswordRequest = (email: string): Promise<{ message: string }> =>
  apiRequest(
    "/api/auth/forget-password",
    { body: { email, redirectTo: BASE_URL } },
    "Failed to send password reset email"
  );

export const resendVerificationEmailRequest = (email: string): Promise<{ message: string }> =>
  apiRequest(
    "/api/auth/send-verification-email",
    { body: { email } },
    "Failed to send verification email"
  );

// Resolves to null only when the server rejects the token. Anything else (offline,
// server error) throws, so callers don't mistake it for a signed-out user.
export const getUserData = async (authToken: string): Promise<UserData | null> => {
  try {
    return await apiRequest<UserData>(
      "/api/user",
      { method: "GET", authToken },
      "Failed to fetch user data"
    );
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return null;
    throw err;
  }
};

export const loadUserFromStorage = async (): Promise<User | null> => {
  const { user: savedUser } = (await browser.storage.local.get("user")) as {
    user?: Parameters<typeof User.fromJSON>[0];
  };

  if (!savedUser) {
    return null;
  }

  try {
    // Without the API host permission the refresh below is blocked by the
    // browser, which is indistinguishable from a rejected token. Keep the
    // stored session so a revoked permission doesn't silently sign the user
    // out — the options page prompts them to re-grant it.
    if (!(await hasApiPermission())) {
      return User.fromJSON(savedUser);
    }

    const freshUserData = await getUserData(savedUser.authToken);

    if (!freshUserData) {
      clearUserFromStorage();
      return null;
    }

    const updatedUserData = {
      email: freshUserData.data.email,
      emailVerified: freshUserData.data.emailVerified || false,
      authToken: savedUser.authToken,
      extensionsPlus: freshUserData.data.extensionsPlus || false,
      planType: freshUserData.data.planType ?? null,
    };
    const updatedUser = User.fromJSON(updatedUserData);
    saveUserToStorage(updatedUser);
    return updatedUser;
  } catch (err) {
    // The check itself failed, which says nothing about the session. Stay signed in.
    console.error("Error loading user data:", err);
    return User.fromJSON(savedUser);
  }
};

export const saveUserToStorage = (user: User): void => {
  browser.storage.local.set({ user: user.toJSON() });
};

export const clearUserFromStorage = (): void => {
  browser.storage.local.remove(["user"]);
};

export const signOutRequest = async (authToken: string): Promise<{ message: string }> => {
  try {
    clearUserFromStorage();
    return await apiRequest(
      "/api/auth/sign-out",
      { authToken, body: {} },
      "Sign out failed"
    );
  } catch (error) {
    clearUserFromStorage();
    console.error("Sign out error:", error);
    throw error;
  }
};

export const signInWithGoogle = async (): Promise<AuthResponse> => {
  try {
    const { url: authUrl, secureToken } = await apiRequest<{ url: string; secureToken: string }>(
      "/api/auth/sign-in/social",
      { body: { provider: "google", disableRedirect: true } },
      "Failed to initiate Google sign-in"
    );

    if (!secureToken) {
      throw new Error("No secureToken parameter found in auth URL");
    }

    const isReturnUrl = (url?: string) =>
      !!url &&
      (url.startsWith("https://api.groundedmomentum.com") ||
        url.startsWith(BASE_URL));

    // Desktop Firefox/Chrome get a centered popup window. Firefox for Android
    // has no `windows` API, so fall back to opening the auth flow in a tab.
    if (browser.windows) {
      const width = 500;
      const height = 600;

      const currentWindow = await browser.windows.getCurrent();
      const left = Math.round(
        (currentWindow.width || screen.width) / 2 -
          width / 2 +
          (currentWindow.left || 0)
      );
      const top = Math.round(
        (currentWindow.height || screen.height) / 2 -
          height / 2 +
          (currentWindow.top || 0)
      );

      const popupWindow = await browser.windows.create({
        url: authUrl,
        type: "popup",
        width,
        height,
        left,
        top,
      });

      if (!popupWindow?.id) {
        throw new Error("Failed to open popup window");
      }

      const windowId = popupWindow.id;

      await new Promise<void>((resolve) => {
        const checkUrl = async () => {
          try {
            const tabs = await browser.tabs.query({ windowId });
            if (tabs.length > 0 && isReturnUrl(tabs[0].url)) {
              clearInterval(intervalId);
              removeListener();
              await browser.windows.remove(windowId);
              resolve();
            }
          } catch (error) {
            clearInterval(intervalId);
            removeListener();
            resolve();
          }
        };

        const intervalId = setInterval(checkUrl, 500);

        const removeListener = () => {
          browser.windows.onRemoved.removeListener(closedListener);
        };

        const closedListener = (closedWindowId: number) => {
          if (closedWindowId === windowId) {
            clearInterval(intervalId);
            removeListener();
            resolve();
          }
        };

        browser.windows.onRemoved.addListener(closedListener);
      });
    } else {
      const authTab = await browser.tabs.create({ url: authUrl, active: true });
      const tabId = authTab.id;

      if (tabId == null) {
        throw new Error("Failed to open auth tab");
      }

      await new Promise<void>((resolve) => {
        const cleanup = () => {
          clearInterval(intervalId);
          browser.tabs.onRemoved.removeListener(closedListener);
        };

        const checkUrl = async () => {
          try {
            const tab = await browser.tabs.get(tabId);
            if (isReturnUrl(tab.url)) {
              cleanup();
              await browser.tabs.remove(tabId).catch(() => {});
              resolve();
            }
          } catch (error) {
            cleanup();
            resolve();
          }
        };

        const intervalId = setInterval(checkUrl, 500);

        const closedListener = (closedTabId: number) => {
          if (closedTabId === tabId) {
            cleanup();
            resolve();
          }
        };

        browser.tabs.onRemoved.addListener(closedListener);
      });
    }

    const backendResponse = await apiRequest<AuthResponse>(
      "/api/oauth/exchange-code",
      { body: { secureToken } },
      "Google sign-in failed"
    );

    return backendResponse;
  } catch (error: any) {
    console.error("Google sign-in error:", error);
    throw new Error("Google sign-in failed");
  }
};
