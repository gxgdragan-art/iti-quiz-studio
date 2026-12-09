const options = (...labels) => labels.map((label, index) => ({ id: String(index + 1), label }));
const item = (id, disciplineId, chapterId, type, prompt, interaction, answer, explanation, sourceId, locator, extra = {}) => ({
  id, revision: 1, disciplineId, chapterId, type, prompt, interaction, answer, explanation,
  origin: "supplemental", difficulty: "basic", sourceRefs: [{ sourceId, locator }],
  review: { status: "verified", method: "Verificare editorială și comparație cu sursa" }, ...extra
});

export async function starterBank() {
  const response = await fetch(new URL("../public/excel-range.png", import.meta.url));
  if (!response.ok) throw new Error("Diagrama Excel nu s-a putut încărca.");
  const diagram = await new Promise((resolve, reject) => {
    response.blob().then(blob => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    }, reject);
  });
  const office = "Birotică și comunicare";
  const programming = "Programarea calculatoarelor";
  const guide = "ghid";
  const stock = "stoc";
  const shipment = "expediere";
  return {
    schemaVersion: 1, bankId: "iti-supliment-01", bankVersion: 1,
    sources: [
      { id: guide, title: "ITI – Ghid vizual de recapitulare, 9 decembrie 2026" },
      { id: stock, title: "ITI 22 – VerificareStocHartie.cpp" },
      { id: shipment, title: "ITI 22 – VerificareComandaExpediere.cpp" }
    ],
    questions: [
      item("office-01", office, "Excel", "single_choice", "Ce reprezintă un worksheet în Excel?",
        { options: options("O foaie de calcul", "Un registru de lucru", "O celulă", "O formulă") }, "1",
        "Worksheet înseamnă foaie de calcul. Mai multe foi pot face parte dintr-un workbook.", guide, "p. 4"),
      item("office-02", office, "PowerPoint", "multiple_choice", "Care două elemente organizează conținutul unui diapozitiv?",
        { options: options("Layout", "Placeholder", "Recycle Bin", "Clipboard history"), selectionCount: 2 }, ["1", "2"],
        "Layout stabilește aranjarea elementelor, iar un placeholder este un spațiu rezervat pentru conținut.", guide, "p. 6"),
      item("office-03", office, "PowerPoint", "true_false", "Un efect de tranziție se aplică la trecerea dintre diapozitive.",
        {}, true, "Tranziția are loc între diapozitive. O animație se aplică unui obiect de pe un diapozitiv.", guide, "p. 5"),
      item("office-04", office, "Excel", "visual_identification", "Ce adresă are domeniul evidențiat în diagramă?",
        { options: options("A1:B2", "B2:C3", "B2:B3", "C2:D3") }, "2",
        "Selecția pornește din B2 și se termină în C3. Cele două adrese se separă prin două puncte.", guide, "p. 4, diagramă proprie",
        { media: [{ src: diagram, alt: "Grilă cu coloanele A, B, C și D și rândurile 1, 2 și 3. Sunt evidențiate cele două celule din mijloc pe fiecare dintre ultimele două rânduri." }] }),
      item("office-05", office, "Excel", "fill_blank", "Scrie adresa domeniului care începe la A1 și se termină la C2.",
        { fields: ["Adresa domeniului"], foldCase: true }, [["A1:C2"]],
        "Un domeniu dreptunghiular se scrie prin adresa colțului stânga sus și adresa colțului dreapta jos, separate prin două puncte.", guide, "p. 4"),
      item("office-06", office, "Word", "matching", "Asociază termenii din Word cu echivalentele lor în română.",
        { fields: ["Ruler", "Bullets", "Styles"], options: options("Marcatori de listă", "Stiluri de formatare", "Riglă") },
        ["3", "1", "2"], "Ruler înseamnă riglă, Bullets înseamnă marcatori de listă, iar Styles înseamnă stiluri de formatare.", guide, "p. 3"),
      item("cpp-01", programming, "C++ · Condiții", "code_interpretation", "Ce valoare afișează fragmentul pentru stoc egal cu 15 și necesar egal cu 9?",
        { code: "if (stoc > necesar) {\n    cout << stoc - necesar;\n}", fields: ["Valoarea afișată"] }, [["6"]],
        "Condiția este adevărată. Diferența dintre 15 și 9 este 6.", stock, "l. 26–27, fragment pedagogic adaptat",
        { audio: { segments: ["Dacă stocul este mai mare decât necesarul, cu see-out afișez stocul minus necesarul."] } }),
      item("cpp-02", programming, "C++ · Bucle", "step_execution", "Se verifică două articole. Primul are 1 bucată pregătită din 2 comandate, al doilea are 3 din 3. Urmărește contorul diferențelor.",
        { code: "int diferente = 0;\nfor (int articol = 1; articol <= 2; articol++) {\n    cin >> comandate >> pregatite;\n    if (pregatite < comandate) {\n        diferente = diferente + 1;\n    }\n}", fields: ["După primul articol", "După al doilea articol"] },
        [["1"], ["1"]], "Primul articol are un deficit și contorul ajunge la 1. La al doilea articol valorile sunt egale, deci contorul rămâne 1.", shipment, "l. 6 și l. 12–22, fragment pedagogic adaptat",
        { difficulty: "intermediate", audio: { segments: [
          "Inițializez contorul diferențelor cu zero.",
          "Pentru fiecare dintre cele două articole, cu see-in citesc cantitatea comandată și cantitatea pregătită.",
          "Dacă am pregătit mai puține bucăți decât s-au comandat, cresc contorul cu unu."
        ] } })
    ]
  };
}
