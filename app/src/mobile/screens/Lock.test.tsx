// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ApiError, api } from "../../api";
import { setLanguage } from "../../i18n";
import { FaceId, LockGate, b64uDecode, b64uEncode, faceIdOn } from "./Lock";

const bytes = (...n: number[]) => new Uint8Array(n).buffer;

const createOptions = { publicKey: { challenge: "AQID", rp: { id: "mac.ts.net", name: "Delilah" }, user: { id: "BAUF", name: "phone", displayName: "phone" }, excludeCredentials: [{ id: "Bw", type: "public-key" }], pubKeyCredParams: [{ type: "public-key", alg: -7 }] } };
const getOptions = { publicKey: { challenge: "AQID", rpId: "mac.ts.net", allowCredentials: [{ id: "Bw", type: "public-key" }], userVerification: "required" } };

const created = { id: "Bw", rawId: bytes(7), type: "public-key", response: { attestationObject: bytes(1, 2), clientDataJSON: bytes(3), getTransports: () => ["internal"] }, getClientExtensionResults: () => ({}) };
const asserted = { id: "Bw", rawId: bytes(7), type: "public-key", response: { authenticatorData: bytes(9), clientDataJSON: bytes(3), signature: bytes(4, 5), userHandle: null }, getClientExtensionResults: () => ({}) };

const credentials = { create: vi.fn(), get: vi.fn() };

beforeEach(() => {
  setLanguage("en");
  localStorage.clear();
  credentials.create.mockReset().mockResolvedValue(created);
  credentials.get.mockReset().mockResolvedValue(asserted);
  Object.defineProperty(navigator, "credentials", { configurable: true, value: credentials });
  vi.stubGlobal("PublicKeyCredential", function () {});
  vi.spyOn(api, "passkeyRegisterStart").mockResolvedValue(createOptions);
  vi.spyOn(api, "passkeyRegisterFinish").mockResolvedValue({ ok: true });
  vi.spyOn(api, "passkeyVerifyStart").mockResolvedValue(getOptions);
  vi.spyOn(api, "passkeyVerifyFinish").mockResolvedValue({ ok: true });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const hide = (state: "hidden" | "visible") => {
  Object.defineProperty(document, "visibilityState", { configurable: true, value: state });
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
};

describe("base64url", () => {
  it("round-trips bytes with no padding", () => {
    expect(b64uEncode(bytes(251, 255, 254))).toBe("-__-");
    expect(Array.from(new Uint8Array(b64uDecode("-__-")))).toEqual([251, 255, 254]);
    expect(Array.from(new Uint8Array(b64uDecode("Bw")))).toEqual([7]);
  });
});

describe("FaceId switch", () => {
  it("says plainly that it only locks this app's screen", () => {
    render(<FaceId />);
    expect(screen.getByText(/only locks the screen of this app/i)).toBeTruthy();
    expect(screen.getByText(/does not protect the access token/i)).toBeTruthy();
  });

  it("registers a passkey (options decoded, credential sent as base64url) and turns on", async () => {
    render(<FaceId />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Lock with Face ID" }));
    await waitFor(() => expect(api.passkeyRegisterFinish).toHaveBeenCalled());
    const pk = credentials.create.mock.calls[0][0].publicKey;
    expect(pk.challenge).toBeInstanceOf(ArrayBuffer);
    expect(Array.from(new Uint8Array(pk.challenge))).toEqual([1, 2, 3]);
    expect(pk.user.id).toBeInstanceOf(ArrayBuffer);
    expect(pk.excludeCredentials[0].id).toBeInstanceOf(ArrayBuffer);
    expect(api.passkeyRegisterFinish).toHaveBeenCalledWith({
      id: "Bw",
      rawId: "Bw",
      type: "public-key",
      response: { attestationObject: "AQI", clientDataJSON: "Aw", transports: ["internal"] },
      extensions: {},
    });
    expect(faceIdOn()).toBe(true);
    await waitFor(() => expect((screen.getByRole("checkbox", { name: "Lock with Face ID" }) as HTMLInputElement).checked).toBe(true));
  });

  it("stays off and shows the error when the registration fails", async () => {
    credentials.create.mockRejectedValue(new Error("cancelled"));
    render(<FaceId />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Lock with Face ID" }));
    expect((await screen.findByRole("alert")).textContent).toContain("cancelled");
    expect(faceIdOn()).toBe(false);
    expect(api.passkeyRegisterFinish).not.toHaveBeenCalled();
  });

  it("turning it off asks for a successful assertion first", async () => {
    localStorage.setItem("delilah.faceid", "1");
    render(<FaceId />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Lock with Face ID" }));
    await waitFor(() => expect(faceIdOn()).toBe(false));
    expect(api.passkeyVerifyFinish).toHaveBeenCalled();

    localStorage.setItem("delilah.faceid", "1");
    credentials.get.mockRejectedValue(new Error("no"));
    cleanup();
    render(<FaceId />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Lock with Face ID" }));
    await screen.findByRole("alert");
    expect(faceIdOn()).toBe(true);
  });

  it("says so when the browser has no passkeys", () => {
    vi.stubGlobal("PublicKeyCredential", undefined);
    render(<FaceId />);
    expect((screen.getByRole("checkbox", { name: "Lock with Face ID" }) as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByText(/doesn't support passkeys/i)).toBeTruthy();
  });
});

describe("LockGate", () => {
  const app = () => (
    <LockGate>
      <p>secret screen</p>
    </LockGate>
  );

  it("shows the app when Face ID is off, even after the page is hidden", () => {
    render(app());
    expect(screen.getByText("secret screen").closest("[hidden]")).toBeNull();
    hide("hidden");
    hide("visible");
    expect(screen.queryByRole("button", { name: "Unlock" })).toBeNull();
  });

  it("is locked on open and unlocks by an assertion", async () => {
    localStorage.setItem("delilah.faceid", "1");
    render(app());
    expect(screen.getByText("secret screen").closest("[hidden]")).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Unlock" }));
    await waitFor(() => expect(screen.getByText("secret screen").closest("[hidden]")).toBeNull());
    expect(credentials.get.mock.calls[0][0].publicKey.allowCredentials[0].id).toBeInstanceOf(ArrayBuffer);
    expect(api.passkeyVerifyFinish).toHaveBeenCalledWith({
      id: "Bw",
      rawId: "Bw",
      type: "public-key",
      response: { authenticatorData: "CQ", clientDataJSON: "Aw", signature: "BAU", userHandle: null },
      extensions: {},
    });
  });

  it("locks again when the page goes hidden", async () => {
    localStorage.setItem("delilah.faceid", "1");
    render(app());
    fireEvent.click(screen.getByRole("button", { name: "Unlock" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Unlock" })).toBeNull());
    hide("hidden");
    expect(screen.getByRole("button", { name: "Unlock" })).toBeTruthy();
    expect(screen.getByText("secret screen").closest("[hidden]")).not.toBeNull();
  });

  it("stays locked when the assertion is refused, and says why", async () => {
    localStorage.setItem("delilah.faceid", "1");
    vi.spyOn(api, "passkeyVerifyFinish").mockRejectedValue(new ApiError("the assertion was refused", 400));
    render(app());
    fireEvent.click(screen.getByRole("button", { name: "Unlock" }));
    expect((await screen.findByRole("alert")).textContent).toContain("refused");
    expect(screen.getByText("secret screen").closest("[hidden]")).not.toBeNull();
  });

  it("never touches the token: no storage key of the device is read or changed", async () => {
    localStorage.setItem("delilah.faceid", "1");
    localStorage.setItem("delilah.token", "dlh_x");
    render(app());
    fireEvent.click(screen.getByRole("button", { name: "Unlock" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Unlock" })).toBeNull());
    hide("hidden");
    expect(localStorage.getItem("delilah.token")).toBe("dlh_x");
  });
});

describe("LockGate without a passkey on the Mac", () => {
  it("drops the lock when the daemon says there is no passkey (409)", async () => {
    localStorage.setItem("delilah.faceid", "1");
    vi.spyOn(api, "passkeyVerifyStart").mockRejectedValue(new ApiError("this device has no passkey", 409));
    render(
      <LockGate>
        <p>secret screen</p>
      </LockGate>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Unlock" }));
    await waitFor(() => expect(screen.getByText("secret screen").closest("[hidden]")).toBeNull());
    expect(faceIdOn()).toBe(false);
  });
});
