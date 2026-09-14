import {
  handleAcademicsGet,
  handleAcademicsMutation,
} from "@/lib/academics/handlers";
import {
  parseSkillConfigList,
  parseSkillConfigRecord,
} from "@/lib/academics/types";

const DJANGO_SKILLS_PATH = "/api/academics/config/skills/";

export async function GET(request: Request) {
  const incoming = new URL(request.url).searchParams;
  const outgoing = new URLSearchParams();
  for (const name of ["include_inactive", "search"] as const) {
    const value = incoming.get(name);
    if (value) outgoing.set(name, value);
  }
  for (const value of incoming.getAll("curriculum_subject")) {
    outgoing.append("curriculum_subject", value);
  }
  const query = outgoing.toString();
  const path = query ? `${DJANGO_SKILLS_PATH}?${query}` : DJANGO_SKILLS_PATH;
  return handleAcademicsGet(path, parseSkillConfigList);
}

export async function POST(request: Request) {
  return handleAcademicsMutation(
    request,
    DJANGO_SKILLS_PATH,
    "POST",
    parseSkillConfigRecord,
  );
}
