/**
 * Google Wallet, behind the WalletProvider port.
 *
 * The database is the source of truth: this only ever pushes a copy outwards. A failure here is
 * logged by the caller and never undoes a stamp (CLAUDE.md section 4).
 */

import { env } from "@/config/env";
import { isGoogleWalletEnabled } from "@/config/features";
import type { PassSubject, WalletProvider } from "@/ports/wallet";
import { GoogleWalletApi, type WalletApi } from "./api";
import { issuerId, readServiceAccount, type ServiceAccount } from "./credentials";
import { buildLoyaltyClass, buildLoyaltyObject, classIdFor, objectIdFor } from "./payloads";
import { buildSaveUrl } from "./save-link";

export class GoogleWalletProvider implements WalletProvider {
  readonly kind = "google" as const;

  constructor(
    private readonly api?: WalletApi,
    private readonly serviceAccount?: ServiceAccount,
    private readonly issuer?: string,
  ) {}

  isEnabled(): boolean {
    return isGoogleWalletEnabled();
  }

  private account(): ServiceAccount {
    return this.serviceAccount ?? readServiceAccount();
  }

  private client(): WalletApi {
    return this.api ?? new GoogleWalletApi(this.account());
  }

  private issuerId(): string {
    return this.issuer ?? issuerId();
  }

  /**
   * One class per campaign, created the first time it is needed and then left alone. The class
   * is the design; the object is the customer's card.
   */
  private async ensureClass(subject: PassSubject): Promise<void> {
    const api = this.client();
    const id = classIdFor(this.issuerId(), subject.campaign.id);
    if (await api.getClass(id)) return;
    await api.insertClass(
      buildLoyaltyClass(this.issuerId(), subject, { appBaseUrl: env().APP_BASE_URL }),
    );
  }

  /**
   * The "Add to Google Wallet" target. The object is created through the REST API first, so the
   * signed link only has to reference it — which keeps the URL short.
   */
  async addToWalletUrl(subject: PassSubject): Promise<string | null> {
    if (!this.isEnabled()) return null;

    const api = this.client();
    const objectId = objectIdFor(this.issuerId(), subject.card.id);
    const payload = buildLoyaltyObject(this.issuerId(), subject);

    await this.ensureClass(subject);
    if (await api.getObject(objectId)) {
      // Already there: make sure it shows the current stamp count before we link to it.
      await api.patchObject(objectId, payload);
    } else {
      await api.insertObject(payload);
    }

    return buildSaveUrl(this.account(), { id: payload.id, classId: payload.classId });
  }

  /**
   * On each approved stamp: PATCH the object, and the card on the phone updates.
   *
   * `changeMessage` is Apple's mechanism — Google writes its own update text — so it is not used
   * here. The port keeps one signature for both Wallets.
   */
  async updatePass(subject: PassSubject, _changeMessage?: string): Promise<void> {
    if (!this.isEnabled()) return;

    const api = this.client();
    const objectId = objectIdFor(this.issuerId(), subject.card.id);
    const payload = buildLoyaltyObject(this.issuerId(), subject);

    if (!(await api.getObject(objectId))) {
      // The customer never saved the pass, or it was created before the Wallet was switched on.
      // Nothing to update; the web card still has the stamps.
      return;
    }

    await api.patchObject(objectId, {
      state: payload.state,
      loyaltyPoints: payload.loyaltyPoints,
      textModulesData: payload.textModulesData,
    });
  }
}
