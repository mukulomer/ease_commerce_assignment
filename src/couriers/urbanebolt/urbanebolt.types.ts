export interface UBAuthRequest {
  username: string;
  password: string;
}

export interface UBAuthResponse {
  token: string;
}

export interface UBManifestRequest {
  customerCode: string;
  orderNumber: string;
  declaredValue: number;
  itemDescription: string;
  collectableValue: number;
  height: number;
  length: number;
  breadth: number;
  pieces: number;
  weight: number;
  serviceType: string;
  payMode: string;
  // Shipper
  shprName: string;
  shprMobile: number;
  shprEmail: string;
  shprAddress: string;
  shprAddressType: string;
  shprCity: string;
  shprState: string;
  shprCountry: string;
  shprPincode: number;
  // Consignee
  consName: string;
  consMobile: number;
  consEmail: string;
  consAddress: string;
  consAddressType: string;
  consCity: string;
  consState: string;
  consCountry: string;
  consPincode: number;
  // Return address
  rtnName: string;
  rtnMobile: number;
  rtnEmail: string;
  rtnAddress: string;
  rtnAddressType: string;
  rtnCity: string;
  rtnState: string;
  rtnCountry: string;
  rtnPincode: number;
  // Invoice
  invoiceNumber: string;
  invoiceDate: string;
  invoiceValue: number;
  itemQuantity: number;
}

export interface UBManifestResponseItem {
  awb?: string;
  AWB?: string;
  orderNumber?: string;
  status?: string;
  message?: string;
  error?: string;
  [key: string]: unknown;
}

export interface UBTrackingEvent {
  status: string;
  description?: string;
  timestamp?: string;
  location?: string;
  [key: string]: unknown;
}

export interface UBTrackResponse {
  awb?: string;
  status?: string;
  currentStatus?: string;
  trackingData?: UBTrackingEvent[];
  [key: string]: unknown;
}

export interface UBCancelResponse {
  success?: boolean;
  message?: string;
  status?: string;
  [key: string]: unknown;
}
