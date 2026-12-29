// Stands in for what the playground never reaches: the parsers of languages the
// demo is not written in, and the browser a server draws pictures with.
const absent = () => {
  throw new Error("the playground does not have this; run lienzo on a project for it");
};

export { absent as parse, absent as chromium };
