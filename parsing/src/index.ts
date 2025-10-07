import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
import { RefProxy, TextItem } from "pdfjs-dist/types/src/display/api";

const OFFSET_BUFFER = 1;
const REPRESENTATION_REGEX = /(?<=Representation: ).*/;
const XX_YY_NOTATION_REGEX = /^(\d\d)\/(\d\d)$/;

// declare module "pdfjs-dist/types/src/display/api" {
//     interface PDFDocumentProxy {
//         getOutline(): Promise<
//
//         >
//     }
// }

type Outline = Awaited<ReturnType<pdfjs.PDFDocumentProxy["getOutline"]>>;
type Dest = [RefProxy, object, number, number, number | null];

async function getDefinitionDest(pdf: pdfjs.PDFDocumentProxy): Promise<Dest | null> {
    const outline = await pdf.getOutline();

    const controlFunctionsSection = outline.find((section) => section.title.startsWith("8"));
    if (controlFunctionsSection === undefined) return null;

    const definitionSection = (controlFunctionsSection.items as Outline).find((item) => item.title.startsWith("8.3"));
    if (definitionSection === undefined) return null;
    const dest = definitionSection.items[0]?.dest as Dest;
    return dest;
}


interface Current {
    section: string;
    name: string;
    representations: number[][];
}

const enum State {
    SECTION = 0,
    NAME,
    REPRESENTATION,
    DESCRIPTION
}

async function main() {
    const pdf = await pdfjs.getDocument("ECMA-48_5th_edition_june_1991.pdf").promise;

    const dest = await getDefinitionDest(pdf);
    if (dest === null) {
        console.log("Something went terribly wrong!");
        return;
    }

    const pageNumber = await pdf.getPageIndex(dest[0]) + 1;

    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    const items = content.items as TextItem[];

    const top = dest[3];

    let i = items.findIndex((item) => item.transform[5] < top - item.transform[0] + OFFSET_BUFFER) + 1;
    // console.log(items[i].transform[5], top - items[i].transform[0] + OFFSET_BUFFER);

    let state: State = State.SECTION;
    let current: Partial<Current> = {};

    out: while (i < 200) {
        const item = items[i];
        if (item.height === 0) {
            i++;
            continue;
        }

        switch (state) {
            case State.SECTION:
                current.section = item.str;
                state = State.NAME;
                i++;
                break;
            case State.NAME:
                current.name = item.str;
                state = State.REPRESENTATION;
                i += 3; // SKIP NOTATION
                break;
            case State.REPRESENTATION:
                const match = item.str.match(REPRESENTATION_REGEX);
                if (match === null) throw Error("Representation match was fucked up");
                const rawRepresentations = match[0].split(" or ").map((rep) => rep.split(" "));
                const representations = rawRepresentations.map<number[]>((rep) => {
                    const parts = rep.map<number>((part) => {
                        let match;
                        if (match = part.match(XX_YY_NOTATION_REGEX)) {
                            const number = parseInt(match[1]) * 16 + parseInt(match[2]);
                            return number;
                        } else {
                            console.log(part);
                            throw Error("No match for representation part");
                        }
                    });
                    return parts;
                });
                current.representations = representations;
                console.log(current);
                current = {};
                state = State.DESCRIPTION;
                i++;
                break;
            case State.DESCRIPTION:
                if (item.fontName !== "g_d0_f1") {
                    state = State.SECTION;
                    continue;
                }
                i++;
                break;
        }
    }
}
main();
