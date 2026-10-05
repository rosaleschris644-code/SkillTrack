import {
  handleQuestionBankDelete,
  handleQuestionBankDetail,
  handleQuestionBankUpdate,
} from "@/lib/assessments/question-bank-handlers";
import { parsePositiveResourceId } from "@/lib/assessments/validation";
import { apiError } from "@/lib/auth/responses";

type RouteContext = { params: Promise<{ itemId: string }> };

async function itemIdFrom(context: RouteContext): Promise<number | null> {
  const { itemId } = await context.params;
  return parsePositiveResourceId(itemId);
}

export async function GET(_request: Request, context: RouteContext) {
  const itemId = await itemIdFrom(context);
  return itemId ? handleQuestionBankDetail(itemId) : apiError("Not found.", 404);
}

export async function PATCH(request: Request, context: RouteContext) {
  const itemId = await itemIdFrom(context);
  return itemId
    ? handleQuestionBankUpdate(request, itemId)
    : apiError("Not found.", 404);
}

export async function DELETE(request: Request, context: RouteContext) {
  const itemId = await itemIdFrom(context);
  return itemId
    ? handleQuestionBankDelete(request, itemId)
    : apiError("Not found.", 404);
}
