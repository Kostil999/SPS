// A working example program for the whole hall in SCL. The player can load it, watch it online,
// change it or delete it and write his own. The test in halle.test.ts runs it for minutes of simulated time.
import type { Tag } from '../engine'

export const HALLE_MERKER: Tag[] = [
  { name: 'Betrieb', type: 'Bool', address: '%M0.0', comment: 'Automatik läuft (Selbsthaltung Start/Stop/Not-Aus)' },
  { name: 'TC_Schritt', type: 'Int', address: '%MW10', comment: 'Schrittkette Transferwagen' },
  { name: 'TC_Auftrag', type: 'Int', address: '%MW12', comment: 'Endpunkt, der bedient wird (4116..4626)' },
  { name: 'TC_Quelle', type: 'Int', address: '%MW14', comment: 'Entstapler-Ausgang mit dem richtigen Palettentyp' },
  { name: 'Etikett_Schritt', type: 'Int', address: '%MW16', comment: 'Schrittkette Logopak 5232' }
]

const lanes: [string, string, string, number][] = [
  ['2142', '4112', '4114', 1], ['2143', '4122', '4124', 2], ['2144', '4212', '4214', 3],
  ['2145', '4222', '4224', 4], ['2146', '4312', '4314', 5], ['2147', '4322', '4324', 6],
  ['2232', '4422', '4424', 7], ['2233', '4522', '4524', 8], ['2234', '4622', '4624', 9]
]

// endpoint -> destacker output with the pallet type of this endpoint
const endpoints: [string, number][] = [
  ['4116', 5034], ['4126', 5034], ['4216', 5044], ['4226', 5044], ['4316', 5024],
  ['4326', 5024], ['4426', 5014], ['4526', 5034], ['4626', 5044]
]

export const HALLE_BEISPIEL_SCL = `// Halle 270077, Beispielprogramm der CSi-SPS (vereinfacht)
// Roboter, Wickler, Entstapler und Transferwagen haben eigene Steuerungen,
// dieses Programm gibt ihnen nur Befehle und fährt die Bänder.

// ---------- Betriebsart
IF "S1_Start" AND "S2_Stop" AND "S0_NotHalt" THEN
  "Betrieb" := TRUE;
END_IF;
IF NOT "S2_Stop" OR NOT "S0_NotHalt" THEN
  "Betrieb" := FALSE;
END_IF;
"H2_Betrieb" := "Betrieb";
"H1_Stoerung" := NOT "S0_NotHalt";
"H3_Warnung" := "B5013_Stapel_leer" OR "B5023_Stapel_leer" OR "B5033_Stapel_leer" OR "B5043_Stapel_leer";

// ---------- Kartontransport: Zulauf, Vereinzelung, Sorter
"M_2121" := "Betrieb";
"M_2122" := "Betrieb";
"M_2123" := "Betrieb";
"M_2131" := "Betrieb";
"M_2141" := "Betrieb";
"M_2211" := "Betrieb";
"M_2231" := "Betrieb";

// Pusher: Artikel passt zum Pickpoint und die Staustrecke ist nicht voll
${lanes.map(([p, acc, , art]) => `"Y_Pusher_${p}" := ("Art_${p}" = ${art}) AND NOT "B${acc}_Stau";`).join('\n')}

// Staustrecken laufen, der Pickpoint hält, sobald ein Karton für den Roboter bereit liegt
${lanes.map(([, acc, pick]) => `"M_${acc}" := "Betrieb";\n"M_${pick}" := "Betrieb" AND NOT "B${pick}_Pick";`).join('\n')}

// ---------- Leerpaletten: Entstapler vereinzeln, wenn die Übergabe frei ist
${['5013', '5023', '5033', '5043'].map(d => {
    const out = d.slice(0, 3) + '4'
    return `"M_${out}" := "Betrieb";\n"Y_${d}_Vereinzeln" := "Betrieb" AND NOT "B${out}_Ende";`
  }).join('\n')}

// ---------- Transferwagen 5111
// Achtung: TC_in_Position gilt für das alte Ziel, bis der Wagen den neuen Befehl gelesen hat.
// Deshalb zusätzlich TC_Position = TC_Ziel prüfen.
"T_TC".TON(IN := "TC_Schritt" = 27, PT := T#1s);
IF NOT "Betrieb" THEN
  "TC_Fahren" := FALSE;
ELSE
  CASE "TC_Schritt" OF
    0:  // Auftrag suchen: volle Palette abholen oder leeren Endpunkt versorgen
      "TC_Fahren" := FALSE;
      "TC_Aufnehmen" := FALSE;
      "TC_Abgeben" := FALSE;
      IF "TC_5113_belegt" THEN
        "TC_Schritt" := 50;
${endpoints.map(([e, q]) => `      ELSIF "P${e}_voll" OR NOT "P${e}_belegt" THEN\n        "TC_Auftrag" := ${e};\n        "TC_Quelle" := ${q};\n        "TC_Schritt" := 10;`).join('\n')}
      END_IF;
    10: // zum Entstapler mit dem richtigen Palettentyp
      "TC_Ziel" := "TC_Quelle";
      "TC_Fahren" := TRUE;
      IF "TC_in_Position" AND ("TC_Position" = "TC_Ziel") AND (("TC_Quelle" = 5014 AND "B5014_Ende") OR ("TC_Quelle" = 5024 AND "B5024_Ende")
         OR ("TC_Quelle" = 5034 AND "B5034_Ende") OR ("TC_Quelle" = 5044 AND "B5044_Ende")) THEN
        "TC_Fahren" := FALSE;
        "TC_Schritt" := 11;
      END_IF;
    11:
      "TC_Aufnehmen" := TRUE;
      "TC_Schritt" := 12;
    12:
      "TC_Aufnehmen" := FALSE;
      IF "TC_Bereit" AND "TC_5112_belegt" THEN
        "TC_Schritt" := 20;
      END_IF;
    20: // zum Endpunkt
      "TC_Ziel" := "TC_Auftrag";
      "TC_Fahren" := TRUE;
      IF "TC_in_Position" AND ("TC_Position" = "TC_Ziel") THEN
        "TC_Fahren" := FALSE;
        IF ${endpoints.map(([e]) => `("TC_Auftrag" = ${e} AND "P${e}_belegt")`).join('\n           OR ')} THEN
          "TC_Schritt" := 21;
        ELSE
          "TC_Schritt" := 25;
        END_IF;
      END_IF;
    21: // volle Palette auf 5113 nehmen
      "TC_Aufnehmen" := TRUE;
      "TC_Schritt" := 22;
    22:
      "TC_Aufnehmen" := FALSE;
      IF "TC_Bereit" AND "TC_5113_belegt" THEN
        "TC_Schritt" := 25;
      END_IF;
    25: // Leerpalette von 5112 abgeben
      "TC_Abgeben" := TRUE;
      "TC_Schritt" := 26;
    26:
      "TC_Abgeben" := FALSE;
      IF "TC_Bereit" AND NOT "TC_5112_belegt" THEN
        "TC_Schritt" := 27;
      END_IF;
    27: // warten, bis die Leerpalette auf dem Endpunkt steht
      IF "T_TC".Q THEN
        IF "TC_5113_belegt" THEN
          "TC_Schritt" := 50;
        ELSE
          "TC_Schritt" := 0;
        END_IF;
      END_IF;
    50: // freien Wickler wählen
      IF NOT "B7100_Wickelpos" THEN
        "TC_Ziel" := 7100;
        "TC_Schritt" := 51;
      ELSIF NOT "B7200_Wickelpos" THEN
        "TC_Ziel" := 7200;
        "TC_Schritt" := 51;
      END_IF;
    51:
      "TC_Fahren" := TRUE;
      IF "TC_in_Position" AND ("TC_Position" = "TC_Ziel") THEN
        "TC_Fahren" := FALSE;
        "TC_Schritt" := 52;
      END_IF;
    52:
      "TC_Abgeben" := TRUE;
      "TC_Schritt" := 53;
    53:
      "TC_Abgeben" := FALSE;
      IF "TC_Bereit" AND NOT "TC_5113_belegt" THEN
        "TC_Schritt" := 0;
      END_IF;
  ELSE
    "TC_Schritt" := 0;
  END_CASE;
END_IF;

// ---------- Strema-Wickler: anhalten, wickeln, weiterfahren
"M_7100" := "Betrieb" AND (NOT "B7100_Wickelpos" OR "W7100_Fertig");
"W7100_Start" := "Betrieb" AND "B7100_Wickelpos" AND NOT "W7100_Fertig" AND "W7100_Bereit";
"M_7200" := "Betrieb" AND (NOT "B7200_Wickelpos" OR "W7200_Fertig");
"W7200_Start" := "Betrieb" AND "B7200_Wickelpos" AND NOT "W7200_Fertig" AND "W7200_Bereit";

// ---------- Drehtische und Logopak 5232
"M_5211" := "Betrieb";
"M_5212" := "Betrieb";
"M_5221" := "Betrieb";
CASE "Etikett_Schritt" OF
  0:
    "M_5231" := "Betrieb";
    "Y_5232_Etikett_ab" := FALSE;
    IF "B5231_Etikettierpos" THEN
      "Etikett_Schritt" := 10;
    END_IF;
  10: // Palette steht, Etikett andrücken
    "M_5231" := FALSE;
    "Y_5232_Etikett_ab" := TRUE;
    IF "B5232_Stempel_unten" THEN
      "Etikett_Schritt" := 20;
    END_IF;
  20:
    "M_5231" := FALSE;
    "Y_5232_Etikett_ab" := FALSE;
    IF "B5232_Stempel_oben" THEN
      "Etikett_Schritt" := 30;
    END_IF;
  30: // weiter, bis die Palette die Lichtschranke verlassen hat
    "M_5231" := "Betrieb";
    "Y_5232_Etikett_ab" := FALSE;
    IF NOT "B5231_Etikettierpos" THEN
      "Etikett_Schritt" := 0;
    END_IF;
ELSE
  "Etikett_Schritt" := 0;
END_CASE;
"M_5241" := "Betrieb";
"Y_5241_Drehen" := TRUE;

// ---------- Lift 5302 und Bereich G1 zum Stapler
"M_5251" := "Betrieb";
"M_5302" := "Betrieb";
"M_G1" := "Betrieb";
`
