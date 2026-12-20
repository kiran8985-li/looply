/**
 * The shapes we send to the Google Wallet API, narrowed to the fields this card uses.
 *
 * Kept as plain types rather than pulling in a generated client: the surface we touch is small,
 * and this way the adapter has no heavyweight dependency to replace later.
 */

export type WalletImage = {
  sourceUri: { uri: string };
  contentDescription: { defaultValue: { language: string; value: string } };
};

export type TextModule = { id: string; header: string; body: string };

export type LoyaltyClassPayload = {
  id: string;
  issuerName: string;
  programName: string;
  programLogo?: WalletImage;
  reviewStatus: "UNDER_REVIEW" | "APPROVED" | "DRAFT";
  hexBackgroundColor?: string;
  countryCode?: string;
  accountNameLabel?: string;
  accountIdLabel?: string;
  textModulesData?: TextModule[];
};

export type LoyaltyObjectPayload = {
  id: string;
  classId: string;
  state: "ACTIVE" | "COMPLETED" | "EXPIRED" | "INACTIVE";
  accountName: string;
  accountId: string;
  loyaltyPoints: {
    label: string;
    balance: { string: string };
  };
  barcode: {
    type: "QR_CODE";
    value: string;
    alternateText: string;
  };
  textModulesData?: TextModule[];
  validTimeInterval?: {
    start: { date: string };
    end: { date: string };
  };
};
