import {
  handleAdminParentLinkCreate,
  handleAdminParentLinksGet,
} from "@/lib/admin-parent-links/handlers";

export const GET = handleAdminParentLinksGet;
export const POST = handleAdminParentLinkCreate;
