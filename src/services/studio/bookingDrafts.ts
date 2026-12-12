import { auth } from "../firebase";

export interface BookingDraftFields {
  consultationMode: "in_person" | "online_text" | "";
  communicationChannel: "whatsapp" | "telegram" | "email" | "";
  serviceId: string; name: string; phone: string; date: string; time: string;
  birthDate: string; birthTime: string; birthplace: string;
  birthLocation: {name:string;district:string;state:string;postalCode:string;accuracy:string;latitude?:number;longitude?:number}|null;
  intention: string; whatsappConsent: boolean; consent: boolean; nonMedical: boolean; step: number;
}
export interface SavedBookingDraft {
  publicReference: string; createdAt: string; expiresAt: string; revision: number; fields: BookingDraftFields;
}
async function request(method: string, payload?: unknown, expectedUid = auth.currentUser?.uid) {
  const user=auth.currentUser;
  if (!user || user.uid !== expectedUid) throw new Error("Sign in to save booking progress.");
  const base=(import.meta.env.VITE_API_BASE_URL || "").replace(/\/$/, "");
  const response=await fetch(base + "/api/bookings/draft",{
    method,headers:{"Authorization":"Bearer "+await user.getIdToken(),"Content-Type":"application/json"},
    ...(payload?{body:JSON.stringify(payload)}:{}),
    signal:AbortSignal.timeout(12000),
  });
  const data=await response.json().catch(()=>null);
  if (!response.ok) throw new DraftSaveError(data?.error || "Could not save booking draft.", response.status);
  if (auth.currentUser?.uid !== expectedUid) throw new Error("Account changed. Reload before continuing.");
  return data;
}
export async function loadBookingDraft():Promise<SavedBookingDraft|null> {
  return (await request("GET")).draft || null;
}
export class DraftSaveError extends Error {
  constructor(message:string, public status:number) { super(message); }
}
export async function saveBookingDraft(publicReference:string,fields:BookingDraftFields,revision:number,uid:string):Promise<Omit<SavedBookingDraft,"fields">> {
  return request("PUT",{publicReference,fields,revision},uid);
}
export function newBookingReference():string {
  const alphabet="23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  const bytes=crypto.getRandomValues(new Uint8Array(8));
  return "PF"+new Date().getFullYear().toString().slice(-2)+"-"+Array.from(bytes,byte=>alphabet[byte & 31]).join("");
}
