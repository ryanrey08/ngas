"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Provider } from "react-redux";
import { PersistGate } from "redux-persist/integration/react";
import { sessionExpired } from "@/features/auth/authSlice";
import { loginUrl } from "@/features/auth/authUtils";
import { configureApiClient } from "@/lib/axios";
import { PERSIST_KEY, ROUTES } from "@/lib/constants";
import { SplashScreen } from "@/components/shared/SplashScreen";
import { AUTH_CHANNEL, makeStore } from "./index";

/** Earlier builds persisted the signed-in user's profile in localStorage; remove it. */
function removeLegacyAuthStorage() {
  try {
    window.localStorage.removeItem(`persist:${PERSIST_KEY}:auth`);
  } catch {
    // Storage may be unavailable (private mode); nothing to clean up then.
  }
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [{ store, persistor }] = useState(() => {
    const created = makeStore();
    let redirecting = false;
    configureApiClient({
      // The backend rejected the token: the proxy has already cleared the cookie. Clear state and
      // send the user to sign in once (the flag stops parallel 401s from redirecting repeatedly).
      onUnauthorized: () => {
        created.store.dispatch(sessionExpired());
        if (typeof window === "undefined" || redirecting) return;
        const { pathname, search } = window.location;
        if (pathname.startsWith(ROUTES.login)) return;
        redirecting = true;
        window.location.replace(loginUrl(`${pathname}${search}`, "expired"));
      },
    });
    if (typeof window !== "undefined") removeLegacyAuthStorage();
    return created;
  });

  // Signed out in another tab: the cookie is already gone, so clear this tab's user data too
  // (AuthGate then sends it to the login page).
  useEffect(() => {
    if (typeof BroadcastChannel === "undefined") return;
    const channel = new BroadcastChannel(AUTH_CHANNEL);
    channel.onmessage = (event) => {
      if (event.data === "signed-out" && store.getState().auth.isAuthenticated) store.dispatch(sessionExpired());
    };
    return () => channel.close();
  }, [store]);

  return (
    <Provider store={store}>
      <PersistGate loading={<SplashScreen />} persistor={persistor}>
        {children}
      </PersistGate>
    </Provider>
  );
}
