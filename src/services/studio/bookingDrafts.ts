import { auth } from "../firebase";

export interface BookingDraftFields {
  serviceId: string; name: string; phone: string; date: string; time: string;
  birthDate: string; birthTime: string; birthplace: string;
  birthLocation: {name:string;district:string;state:string;postalCode:string;accuracy:string;latitude?:number;longitude?:number}|null;
  intention: string; whatsappConsent: boolean; consent: boolean; nonMedical: boolean; step: number;
}
export interface SavedBookingDraft {
  publicReference: string; createdAt: string; expiresAt: string; fields: BookingDraftFields;
}
async function request(method: string, payload?: unknown) {
  const user=auth.currentUser;
  if (!user) throw new Error("Sign in to save booking progress.");
  const response=await fetch("/api/bookings/draft",{
    method,headers:{"Authorization":"Bearer "+await user.getIdToken(),"Content-Type":"application/json"},
    ...(payload?{body:JSON.stringify(payload)}:{}),
    signal:AbortSignal.timeout(12000),
  });
  const data=await response.json().catch(()=>null);
  if (!response.ok) throw new Error(data?.error || "Could not save booking draft.");
  return data;
}
export async function loadBookingDraft():Promise<SavedBookingDraft|null> {
  return (await request("GET")).draft || null;
}
export async function saveBookingDraft(publicReference:string,fields:BookingDraftFields):Promise<void> {
  await request("PUT",{publicReference,fields});
}
export async function deleteBookingDraft():Promise<void> {
  await request("DELETE");
}
export function newBookingReference():string {
  const alphabet="23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  const bytes=crypto.getRandomValues(new Uint8Array(8));
  return "PF"+new Date().getFullYear().toString().slice(-2)+"-"+Array.from(bytes,byte=>alphabet[byte & 31]).join("");
}
