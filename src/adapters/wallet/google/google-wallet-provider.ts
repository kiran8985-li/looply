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
import {
  buildLoyaltyClass,
  buildLoyaltyObject,
  classIdFor,
  containsAll,
  objectIdFor,
} from "./payloads";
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
   * One class per campaign: created the first time it is needed, and patched when what Google
   * holds no longer matches what the campaign now says (dates, stamp labels). Nothing is sent
   * when it already matches, so a stamp does not cost a class write. The class is the design;
   * the object is the customer's card.
   */
  private async ensureClass(subject: PassSubject): Promise<void> {
    const api = this.client();
    const id = classIdFor(this.issuerId(), subject.campaign.id);
    const wanted = buildLoyaltyClass(this.issuerId(), subject);
    const existing = await api.getClass(id);
    if (!existing) {
      await api.insertClass(wanted);
      return;
    }
    // reviewStatus is Google's to move forward once the design is approved; never send it back.
    const { reviewStatus: _reviewStatus, ...editable } = wanted;
    if (!containsAll(existing, editable)) await api.patchClass(id, editable);
  }

  private objectPayload(subject: PassSubject) {
    return buildLoyaltyObject(this.issuerId(), subject, { appBaseUrl: env().APP_BASE_URL });
  }

  /**
   * The "Add to Google Wallet" target. The object is created through the REST API first, so the
   * signed link only has to reference it — which keeps the URL short.
   */
  async addToWalletUrl(subject: PassSubject): Promise<string | null> {
    if (!this.isEnabled()) return null;

    const api = this.client();
    const objectId = objectIdFor(this.issuerId(), subject.card.id);
    const payload = this.objectPayload(subject);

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
    const payload = this.objectPayload(subject);

    if (!(await api.getObject(objectId))) {
      // The customer never saved the pass, or it was created before the Wallet was switched on.
      // Nothing to update; the web card still has the stamps.
      return;
    }

    // The campaign may have been edited since the class was last written (Day 5 Campaign screen).
    await this.ensureClass(subject);
    await api.patchObject(objectId, {
      state: payload.state,
      accountName: payload.accountName,
      loyaltyPoints: payload.loyaltyPoints,
      textModulesData: payload.textModulesData,
      linksModuleData: payload.linksModuleData,
      validTimeInterval: payload.validTimeInterval,
    });
  }

  /**
   * Empty and expire the pass of an erased customer.
   *
   * Google keeps no "delete this object" call, so the pass is overwritten with nothing and set
   * to EXPIRED: the holder sees a dead card, and the copy of their name that was sitting on
   * Google's servers is gone. Every field that could identify anyone is named here explicitly,
   * rather than patched from a payload, so that adding a field to the pass later cannot quietly
   * leave it behind on an erased one.
   */
  async revokePass(cardId: string): Promise<void> {
    if (!this.isEnabled()) return;

    const api = this.client();
    const objectId = objectIdFor(this.issuerId(), cardId);
    if (!(await api.getObject(objectId))) return;

    await api.patchObject(objectId, {
      state: "EXPIRED",
      accountName: "",
      accountId: "",
      barcode: undefined,
      textModulesData: [],
      linksModuleData: { uris: [] },
    });
  }
}
