import React from 'react';
import { LKicker } from '../lapis/Lapis';

/** Legacy section label: the «لاجورد» kicker. */
export function SectionKicker({ children }: { children: string }) {
  return <LKicker title={children} style={{ marginHorizontal: 4, marginTop: 24 }} />;
}
