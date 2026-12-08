// The phone app: pairing until there is a token, then the shell with the current screen.
// The language is the phone's (i18n's "auto" follows navigator.language).
import { useState } from "react";
import { t } from "../i18n";
import { currentToken, takePairSecret } from "./auth";
import { useLive } from "./live";
import { LockGate, FaceId } from "./screens/Lock";
import { Inbox } from "./screens/Inbox";
import { More } from "./screens/More";
import { Notices } from "./screens/Notices";
import { New } from "./screens/New";
import { Pair } from "./screens/Pair";
import { Task } from "./screens/Task";
import { Tasks } from "./screens/Tasks";
import { navigate, useRoute } from "./router";
import { Shell } from "./Shell";

// Read once, before any render: a QR link opens the app with `#pair=<secret>` in the address.
const pairSecret = takePairSecret();

function Paired() {
  const route = useRoute();
  const { state, live } = useLive({ token: currentToken });
  return (
    <Shell route={route} live={state}>
      {route.name === "inbox" ? (
        <Inbox live={live} />
      ) : route.name === "tasks" ? (
        <Tasks live={live} />
      ) : route.name === "new" ? (
        <New />
      ) : route.name === "more" ? (
        <More live={live} />
      ) : route.name === "notices" ? (
        <Notices />
      ) : route.name === "face-id" ? (
        <FaceId />
      ) : route.name === "task" ? (
        <Task key={route.key} taskKey={route.key} live={live} />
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
  return (
    <LockGate>
      <Paired />
    </LockGate>
  );
}
