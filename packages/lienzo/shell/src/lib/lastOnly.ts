// Answers one question at a time. Of those asked meanwhile, only the last is
// answered: the others are about a place the pointer has left.
export function lastOnly<Question>(answer: (question: Question) => Promise<void>) {
  let next: { question: Question } | undefined;
  let answering: Promise<void> | undefined;

  async function answerAll() {
    while (next) {
      const { question } = next;
      next = undefined;
      await answer(question);
    }
  }

  return {
    ask(question: Question) {
      next = { question };
      answering ??= answerAll().finally(() => (answering = undefined));
    },

    // Resolves once every question has its answer.
    settled: () => answering ?? Promise.resolve(),
  };
}
