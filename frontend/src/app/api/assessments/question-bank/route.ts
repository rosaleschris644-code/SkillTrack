import {
  handleQuestionBankCreate,
  handleQuestionBankList,
} from "@/lib/assessments/question-bank-handlers";

export const GET = handleQuestionBankList;
export const POST = handleQuestionBankCreate;
