// The phone app: pairing until there is a token, then the shell with the current screen.
// The language is the phone's (i18n's "auto" follows navigator.language).
import { useState } from "react";
import { t } from "../i18n";
import { currentToken, initAuth, takePairSecret } from "./auth";
import { useLive } from "./live";
import { Pair } from "./screens/Pair";
import { navigate, useRoute } from "./router";
import { Shell } from "./Shell";

initAuth();
// Read once, before any render: a QR link opens the app with `#pair=<secret>` in the address.
const pairSecret = takePairSecret();

function Paired() {
  const route = useRoute();
  const { state } = useLive({ token: currentToken });
  return (
    <Shell route={route} live={state}>
      {route.name === "inbox" ? (
        <p className="m-empty">{t("Nada espera tu respuesta.")}</p>
      ) : (
        <p className="m-empty">{t("Próximamente")}</p>
      )}
    </Shell>
  );
}

export function MobileApp() {
  const route = useRoute();
  const [, setTick] = useState(0);
  if (!currentToken() || route.name === "pair") {
    if (currentToken() && route.name === "pair") {
      // Already paired: nothing to do here.
      navigate({ name: "inbox" });
      return null;
    }
    return (
      <Pair
        secret={pairSecret}
        onPaired={() => {
          setTick((n) => n + 1);
          navigate({ name: "inbox" });
        }}
      />
    );
  }
  return <Paired />;
}
