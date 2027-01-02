// @funcion Pausas de audio
// @criterio Conserva el intervalo, ignora un final sin inicio y limita el silencio a la duración
// @riesgo alto
// @archivos src/lib/silencios.ts
import {test} from "node:test"
import assert from "node:assert/strict"
import {parsearSilencedetect as pares} from "../src/lib/silencios.ts"
test("intervalo completo",()=>assert.deepEqual(pares("silence_start: 1.1\nsilence_end: 2.5",3),[{startSec:1.1,endSec:2.5}]))
test("final huérfano",()=>assert.deepEqual(pares("silence_end: 1",2),[]))
test("fin de archivo",()=>assert.deepEqual(pares("silence_start: 2",3),[{startSec:2,endSec:3}]))
