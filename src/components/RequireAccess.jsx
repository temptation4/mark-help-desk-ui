import { useEffect, useState } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { getAccess, onAccessChange, refreshAccess } from "../lib/access";

/**
 * Wraps the chat. Once the free time is used up and there is no paid pass, whoever opens the chat is sent to the payment
 * page, and `state.from` brings them back afterwards. The answer comes from the server, so it is asked for on arrival.
 */
export default function RequireAccess({ children }) {
  const location = useLocation();
  const [, rerender] = useState(0);

  useEffect(() => {
    const stop = onAccessChange(() => rerender((n) => n + 1));
    refreshAccess();
    return stop;
  }, []);

  if (getAccess().state === "locked") {
    return <Navigate to="/unlock" state={{ from: location.pathname }} replace />;
  }
  return children;
}
