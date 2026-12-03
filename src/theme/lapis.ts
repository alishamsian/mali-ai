/**
 * «لاجورد»: the calm, single-accent palette of the redesign. One brand color (lapis);
 * green, amber and red only where they mean something (income, a due soon, over budget).
 */
export function lapisPalette(mode: 'light' | 'dark') {
  return mode === 'light'
    ? {
        bg: '#F4F5F9',
        surface: '#FFFFFF',
        tile: '#F1F2F7',
        line: '#F0F1F5',
        ink: '#0E1220',
        text2: '#5B6275',
        muted: '#6B7185',
        faint: '#B5B9C6',
        lapis: '#3341D6',
        lapisSoft: '#EDEFFE',
        lapisMid: '#B3B9F2',
        tones: ['#3341D6', '#6C77E4', '#A3AAF0', '#D3D7F8'],
        positive: '#0F7A55',
        expense: '#9C4A50',
        expenseSoft: '#F4ECEC',
        expenseLine: '#AE6268',
        positiveSoft: '#E7F5EF',
        warn: '#B4540A',
        warnSoft: '#FFF3E6',
        danger: '#C0262D',
        shadow: 'rgba(16,24,64,0.06)',
      }
    : {
        bg: '#0B0D14',
        surface: '#161925',
        tile: '#1F2331',
        line: '#232737',
        ink: '#F3F4F8',
        text2: '#B4B9C8',
        muted: '#9097AA',
        faint: '#4B5163',
        lapis: '#7C88FF',
        lapisSoft: '#20264A',
        lapisMid: '#4A5399',
        tones: ['#7C88FF', '#5F6AD6', '#444DA6', '#2E3570'],
        positive: '#4ADE9C',
        expense: '#E8A3A7',
        expenseSoft: '#2A1C1F',
        expenseLine: '#D58A90',
        positiveSoft: '#123326',
        warn: '#F5B566',
        warnSoft: '#33240F',
        danger: '#FF7A7F',
        shadow: 'rgba(0,0,0,0.4)',
      };
}
export type LapisPalette = ReturnType<typeof lapisPalette>;
