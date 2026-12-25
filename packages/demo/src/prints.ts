import eagle from "./prints/eagle.webp";
import iris from "./prints/iris.webp";
import maples from "./prints/maples.webp";
import plum from "./prints/plum.webp";
import poppies from "./prints/poppies.webp";
import shower from "./prints/shower.webp";
import temple from "./prints/temple.webp";

export type Print = {
  id: string;
  title: string;
  artist: string;
  year: string;
  price: number;
  image: string;
  about: string;
};

// The scans are from the Open Access collection of The Metropolitan Museum of
// Art. The shop and its prices are made up.
export const prints: Print[] = [
  {
    id: "shower",
    title: "Sudden Shower over Shin-Ōhashi",
    artist: "Utagawa Hiroshige",
    year: "1857",
    price: 68,
    image: shower,
    about:
      "People caught by the rain on the bridge, and a log raft that does not hurry. The rain is thin lines, cut at more than one angle.",
  },
  {
    id: "plum",
    title: "Plum Garden at Kamata",
    artist: "Utagawa Hiroshige",
    year: "1857",
    price: 68,
    image: plum,
    about:
      "The garden our shop is named after, seen from beside an open palanquin. The sky goes from red to rose in one wipe of the block.",
  },
  {
    id: "maples",
    title: "Maples at Mama",
    artist: "Utagawa Hiroshige",
    year: "1857",
    price: 68,
    image: maples,
    about: "The shrine and its bridge, held between the two trunks of one tree.",
  },
  {
    id: "eagle",
    title: "Fukagawa Susaki and Jūmantsubo",
    artist: "Utagawa Hiroshige",
    year: "1856",
    price: 74,
    image: eagle,
    about: "An eagle over a flooded plain in winter, with Mount Tsukuba far behind it.",
  },
  {
    id: "temple",
    title: "Kinryūsan Temple at Asakusa",
    artist: "Utagawa Hiroshige",
    year: "1856",
    price: 68,
    image: temple,
    about:
      "Snow at the Thunder Gate, from under its paper lantern. The white of the snow is the bare paper.",
  },
  {
    id: "poppies",
    title: "Poppies in the Wind",
    artist: "Katsushika Hokusai",
    year: "about 1830",
    price: 82,
    image: poppies,
    about: "One gust, drawn only through what it does to the petals.",
  },
  {
    id: "iris",
    title: "Iris Gardens at Horikiri",
    artist: "Utagawa Hiroshige II",
    year: "1861",
    price: 58,
    image: iris,
    about: "Made to be cut out and glued to a summer fan, which is why the corners are missing.",
  },
];

export const printOf = (id: string | undefined) => prints.find((print) => print.id === id);
