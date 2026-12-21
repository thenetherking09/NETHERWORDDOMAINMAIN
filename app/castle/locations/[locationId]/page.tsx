import { redirect } from "next/navigation";

type PageProps = { params: Promise<{ locationId: string }> };

const GALLERY_ROUTES: Record<string, string> = {
  SECOND_GALLERY_OTM: "/gallery/otm",
  SECOND_GALLERY_OTN: "/gallery/otn",
  SECOND_GALLERY_CLEAVE: "/gallery/cleave",
  SECOND_GALLERY_TAPE: "/gallery/tape",
  SECOND_GALLERY_STUFF: "/gallery/stuff",
  SECOND_GALLERY_MIX: "/gallery/mix",
  SECOND_GALLERY_HANDGAG: "/gallery/handgag",
  SECOND_GALLERY_BLINDFOLD: "/gallery/blindfold",
  SECOND_GALLERY_OTHER: "/gallery/other",
  SECOND_GALLERY_HALL_OF_FAME: "/gallery/hall-of-fame",
};

export default async function LegacyLocationRoute({ params }: PageProps) {
  const { locationId } = await params;
  if (locationId === "BASEMENT_CONNECTION_CHAMBER") redirect("/contacts");
  if (locationId === "FIRST_ORACLE_CHAMBER" || locationId === "FIRST_ORACLE_ARCHIVE") redirect("/oracle");
  const galleryRoute = GALLERY_ROUTES[locationId];
  if (galleryRoute) redirect(galleryRoute);
  redirect("/workspace");
}
