import { db } from "./db";
import { roDetails } from "@shared/schema";

async function seedRoDetails() {
  console.log("Seeding ro_details default data...");

  const rows = [
    { id: 3, mediaType: "Website",   position: "Student Homepage",                    status: 0, propertyPrefix: "WEB" },
    { id: 4, mediaType: "Website",   position: "Chatpages",                           status: 0, propertyPrefix: "WEB" },
    { id: 5, mediaType: "Mobile APP",position: "Mobile APP",                          status: 0, propertyPrefix: "APP" },
    { id: 7, mediaType: "Email",     position: "Email",                               status: 0, propertyPrefix: "EML" },
    { id: 8, mediaType: "Whatsapp",  position: "Text Message",                        status: 0, propertyPrefix: "WAP" },
    { id: 9, mediaType: "Magazine",  position: "Front Cover Inside",                  status: 0, propertyPrefix: "MAG" },
    { id:10, mediaType: "Magazine",  position: "Back Cover Inside",                   status: 0, propertyPrefix: "MAG" },
    { id:11, mediaType: "Magazine",  position: "Back Cover Outside",                  status: 0, propertyPrefix: "MAG" },
    { id:12, mediaType: "Magazine",  position: "Full Page ( Colour )",                status: 0, propertyPrefix: "MAG" },
    { id:13, mediaType: "Magazine",  position: "Centre Spread",                       status: 0, propertyPrefix: "MAG" },
    { id:14, mediaType: "Magazine",  position: "Horizontal Strip",                    status: 0, propertyPrefix: "MAG" },
    { id:15, mediaType: "Magazine",  position: "Page Opposite to Front Cover Inside", status: 0, propertyPrefix: "MAG" },
    { id:16, mediaType: "Magazine",  position: "Page Opposite to Back Cover inside",  status: 0, propertyPrefix: "MAG" },
    { id:17, mediaType: "Magazine",  position: "Index Page ( Black & White )",        status: 0, propertyPrefix: "MAG" },
    { id:18, mediaType: "Whatsapp",  position: "Banner type",                         status: 0, propertyPrefix: "WAP" },
    { id:19, mediaType: "Whatsapp",  position: "Clip Ad",                             status: 0, propertyPrefix: "WAP" },
    { id:20, mediaType: "Website",   position: "Site Homepage",                       status: 0, propertyPrefix: "WEB" },
    { id:22, mediaType: "Website",   position: "Login Page",                          status: 0, propertyPrefix: "WEB" },
    { id:23, mediaType: "Website",   position: "CAT Activity",                        status: 0, propertyPrefix: "WEB" },
    { id:24, mediaType: "Website",   position: "XAT Activity",                        status: 0, propertyPrefix: "WEB" },
    { id:25, mediaType: "Website",   position: "AIMCAT results pages",                status: 0, propertyPrefix: "WEB" },
  ];

  // Upsert style: insert if not exists (by id)
  // `onConflictDoNothing` prevents duplicate key errors when db:push is run multiple times.
  await db
    .insert(roDetails)
    .values(rows as any)
    .onConflictDoNothing({ target: roDetails.id as any });

  console.log("ro_details seeding complete.");
}

seedRoDetails().catch((err) => {
  console.error("Error seeding ro_details:", err);
  process.exit(1);
}).finally(() => {
  process.exit(0);
});


