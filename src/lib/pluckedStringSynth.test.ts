import {describe,expect,it} from "vitest";
import {createKarplusStrongSamples,noteFrequency} from "./pluckedStringSynth";
describe("instrument-aware plucked string synthesizer",()=>{
 it("calculates equal-tempered frequencies from adjustable A4",()=>{expect(noteFrequency("A4")).toBe(440);expect(noteFrequency("A2")).toBeCloseTo(110,8);expect(noteFrequency("B0")).toBeCloseTo(30.8677,3);expect(noteFrequency("E1")).toBeCloseTo(41.2034,3);expect(noteFrequency("A4",432)).toBe(432);});
 it("uses instrument-specific decay lengths",()=>{expect(createKarplusStrongSamples(110,48000,2.4,"acoustic-guitar")).toHaveLength(115200);expect(createKarplusStrongSamples(110,48000,3,"electric-guitar")).toHaveLength(144000);expect(createKarplusStrongSamples(110,48000,2.6,"bass")).toHaveLength(124800);expect(createKarplusStrongSamples(440,48000,1.4,"ukulele")).toHaveLength(67200);});
 it("produces finite low-note samples for bass and cello",()=>{for(const instrument of ["bass","acoustic-bass","cello"] as const){const samples=createKarplusStrongSamples(noteFrequency("B0"),48000,2.6,instrument);expect(samples).toHaveLength(124800);expect(samples.every(Number.isFinite)).toBe(true);}});
 it("supports viola double-course and piano hammer timbres",()=>{expect(createKarplusStrongSamples(110,48000,2.2,"viola-caipira").every(Number.isFinite)).toBe(true);expect(createKarplusStrongSamples(440,48000,2,"piano").every(Number.isFinite)).toBe(true);});
 it("rejects invalid notes and frequencies",()=>{expect(()=>noteFrequency("H2")).toThrow();expect(()=>createKarplusStrongSamples(0,48000)).toThrow();});
});
