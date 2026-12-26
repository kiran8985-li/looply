"use client";

/**
 * The fastest route at a busy counter: scan the QR code on the customer's pass, and the visit is
 * created and approved in one step. The camera is loaded only when staff ask for it, so the
 * tablet does not hold the camera open all shift, and there is always a typed fallback — a
 * camera can fail, and the card code is printed on the card.
 */

import { useActionState, useEffect, useRef, useState } from "react";
import { scanAction, type ActionState } from "./actions";

export function ScanPanel() {
  const [state, submit, pending] = useActionState<ActionState, FormData>(scanAction, null);
  const [scanning, setScanning] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const regionId = "looply-scanner";

  useEffect(() => {
    if (!scanning) return;
    let scanner: { stop: () => Promise<void>; clear: () => void } | null = null;
    let cancelled = false;

    (async () => {
      try {
        const { Html5Qrcode } = await import("html5-qrcode");
        const instance = new Html5Qrcode(regionId);
        scanner = instance as unknown as { stop: () => Promise<void>; clear: () => void };
        await instance.start(
          { facingMode: "environment" },
          { fps: 10, qrbox: { width: 220, height: 220 } },
          (decoded: string) => {
            if (cancelled) return;
            cancelled = true;
            if (codeRef.current) codeRef.current.value = decoded.split("/").pop() ?? decoded;
            setScanning(false);
            formRef.current?.requestSubmit();
          },
          () => {
            // A frame with no QR code in it. Normal; ignore.
          },
        );
      } catch {
        setCameraError("The camera could not start. Type the card code instead.");
        setScanning(false);
      }
    })();

    return () => {
      cancelled = true;
      scanner?.stop().then(() => scanner?.clear()).catch(() => undefined);
    };
  }, [scanning]);

  return (
    <aside className="h-fit rounded-xl bg-white p-4 shadow-sm">
      <h2 className="text-base font-bold">Scan card</h2>
      <p className="mt-1 text-sm text-brand-ink/70">
        Scan the QR code on the customer&apos;s pass, or type the card code.
      </p>

      <div id={regionId} className={scanning ? "mt-3 overflow-hidden rounded-xl" : "hidden"} />

      <button
        type="button"
        onClick={() => {
          setCameraError(null);
          setScanning((on) => !on);
        }}
        className="mt-3 w-full rounded-xl border-2 border-brand-ink/20 px-4 py-3 text-sm font-bold"
      >
        {scanning ? "Stop camera" : "Open camera"}
      </button>

      <form ref={formRef} action={submit} className="mt-3 space-y-3">
        <div>
          <label htmlFor="code" className="block text-sm font-semibold">
            Card code
          </label>
          <input
            ref={codeRef}
            id="code"
            name="code"
            type="text"
            autoComplete="off"
            placeholder="WEL-0001"
            className="mt-1 w-full rounded-xl border border-brand-ink/20 px-3 py-3 text-base"
          />
        </div>
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" name="idChecked" value="yes" className="size-5" />
          ID checked
        </label>
        <button
          type="submit"
          disabled={pending}
          className="w-full rounded-xl bg-brand-ink px-4 py-3 text-base font-bold text-brand-on-ink disabled:opacity-60"
        >
          {pending ? "Adding…" : "Add stamp"}
        </button>
      </form>

      {cameraError ? (
        <p role="alert" className="mt-3 rounded-lg bg-red-50 p-2.5 text-sm text-red-800">
          {cameraError}
        </p>
      ) : null}
      {state ? (
        <p
          role="status"
          className={`mt-3 rounded-lg p-2.5 text-sm font-medium ${
            state.ok ? "bg-brand-accent/20" : "bg-red-50 text-red-800"
          }`}
        >
          {state.message}
        </p>
      ) : null}
    </aside>
  );
}
