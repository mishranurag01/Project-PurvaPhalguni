import { configureStudioEmulators } from "./studioEmulatorGuard";
import { servicePriceDisplay } from "../src/utils/servicePricing";
configureStudioEmulators();
const { getFirebaseAdminServices } = await import(
  "../src/server/firebaseAdmin"
);
const { auth, db } = getFirebaseAdminServices();
// Fictional disposable emulator identity only. Never use this password elsewhere.
const uid = "studio-demo-admin";
try {
  await auth.createUser({
    uid,
    email: "admin@studio.example.test",
    password: "StudioDemo2026!",
    displayName: "Demo administrator",
  });
} catch (error) {
  if (
    (error as { code?: string }).code !== "auth/uid-already-exists" &&
    (error as { code?: string }).code !== "auth/email-already-exists"
  )
    throw error;
}
await db.doc("admins/" + uid).set({ name: "Demo administrator" });
await db
  .doc("users/" + uid)
  .set({
    id: uid,
    email: "admin@studio.example.test",
    name: "Demo administrator",
    role: "admin",
  });
// Guard above refuses production projects and requires both local emulators.
for (const verified of [true, false]) {
  const clientUid = verified ? 'studio-demo-client' : 'studio-demo-unverified';
  const email = verified ? 'client@example.test' : 'unverified@example.test';
  try { await auth.createUser({ uid: clientUid, email, password: 'LocalClient2026!', emailVerified: verified, displayName: 'Emulator client' }); }
  catch (error) { if (!['auth/uid-already-exists', 'auth/email-already-exists'].includes((error as {code:string}).code)) throw error; }
  await auth.updateUser(clientUid, { emailVerified: verified });
  await db.doc('users/' + clientUid).set({ id: clientUid, role: 'client', email, name: 'Emulator client', consentGiven: true, consentWithdrawn: false, status: 'active' });
}
const booking = {
  id: "studio-demo-request",
  clientId: "studio-demo-client",
  clientName: "Fictional test client",
  clientEmail: "client@example.test",
  clientPhone: "",
  whatsappConsent: false,
  affiliateId: "unassigned",
  affiliateName: "Pending assignment",
  serviceId: "service-c",
  serviceCode: "C",
  serviceName: "Cartomancy",
  date: "2099-08-01",
  timeSlot: "14:00",
  requestedStartAt: "2099-08-01T14:00:00.000Z",
  appointmentTimezone: "Etc/UTC",
  status: "pending_verification",
  paymentStatus: "pending",
  amount: 0,
  currency: "INR",
  version: 1,
  pricingSnapshot: {
    amount: 0,
    currency: "INR",
    source: "publicCatalog/vision",
    activeTier: "festive",
    recordedAt: new Date().toISOString(),
  },
  clientIntention: "Fictional emulator request",
  birthDetailsSnapshot: {
    date: "2000-01-01",
    time: "12:00",
    city: "Example City",
    latitude: 0,
    longitude: 0,
  },
  consentSnapshot: {
    version: "v2.4",
    agreedAt: new Date().toISOString(),
    disclaimerAcknowledged: true,
  },
  createdAt: new Date().toISOString(),
};
await db
  .doc("users/studio-demo-client")
  .set({
    id: "studio-demo-client",
    role: "client",
    name: "Fictional test client",
    email: "client@example.test",
    consentGiven: true,
    consentWithdrawn: false,
  });
await db
  .doc("users/studio-demo-practitioner")
  .set({
    id: "studio-demo-practitioner",
    role: "affiliate",
    name: "Fictional practitioner",
    email: "practitioner@example.test",
  });
const catalogRef = db.doc("publicCatalog/vision");
if (!(await catalogRef.get()).exists) {
  const { DEMO_SERVICES } = await import("../src/services/demoData");
  const services = DEMO_SERVICES.map((service) => {
    const visionPricing = { ...service.visionPricing! };

    if (service.id === "service-c") {
      visionPricing.activeTier = "festive";
      visionPricing.showOriginal = true;
      visionPricing.showDiscounted = false;
    }

    if (service.id === "service-a") {
      visionPricing.festive = 9;
      visionPricing.activeTier = "festive";
      visionPricing.showOriginal = true;
      visionPricing.showDiscounted = false;
      visionPricing.buttonLabel = "Purchase service";
    }

    const activeTier = visionPricing.activeTier ?? "discounted";

    return {
      ...service,
      price: servicePriceDisplay(visionPricing).amount,
      isActive: service.isActive,
      visionPricing: { ...visionPricing, activeTier },
    };
  });

  await catalogRef.set({ services });
}
// Create-only fixtures: restarting tools never rewinds management decisions.
for (const [path, data] of [
  ["bookings/" + booking.id, booking],
  [
    "adminNotifications/studio-demo-created",
    {
      bookingId: booking.id,
      kind: "booking_requested",
      title: "Consultation request received",
      body: "Fictional emulator fixture. Review in Studio.",
      createdAt: booking.createdAt,
      readBy: [],
    },
  ],
] as const) {
  if (!(await db.doc(path).get()).exists) await db.doc(path).create(data);
}
console.log(
  "Fictional Studio emulator fixtures ready. See studio/README.md for demo sign-in.",
);

const { publishPublicReadModels } = await import("../src/server/publicReadModels");
await publishPublicReadModels(db);
