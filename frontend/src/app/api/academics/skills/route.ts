import {
  buildAcademicsListPath,
  handleAcademicsGet,
} from "@/lib/academics/handlers";
import { parseSkillList } from "@/lib/academics/types";

const DJANGO_SKILLS_PATH = "/api/academics/skills/";
const ALLOWED_PARAMS = ["curriculum_subject"] as const;

export async function GET(request: Request) {
  const path = buildAcademicsListPath(
    DJANGO_SKILLS_PATH,
    request.url,
    ALLOWED_PARAMS,
  );
  return handleAcademicsGet(path, parseSkillList);
}
