import { desktopOs, findMudletProfiles } from '@web/firstRun/mudletProfile';

const file = (webkitRelativePath: string) => ({ name: webkitRelativePath.split('/').pop()!, webkitRelativePath });

describe('findMudletProfiles', () => {
  test('finds the databases in the picked profile folder, by exact name in any case', () => {
    const profiles = findMudletProfiles([
      file('Arkadia/Database_counterdaysum.db'),
      file('Arkadia/database_IMPROVEE.db'),
      file('Arkadia/Database_counterdaysum.db.bak'),
      file('Arkadia/map/map.dat'),
    ]);
    expect(profiles).toHaveLength(1);
    expect(profiles[0].name).toBe('Arkadia');
    expect(Object.keys(profiles[0].files).sort()).toEqual(['postepy', 'zabici']);
  });

  test('picking the profiles folder lists each profile, the fullest first', () => {
    const profiles = findMudletProfiles([
      file('profiles/Test/Database_boxestwo.db'),
      file('profiles/Arkadia/Database_boxestwo.db'),
      file('profiles/Arkadia/Database_multibinds.db'),
    ]);
    expect(profiles.map((p) => p.name)).toEqual(['Arkadia', 'Test']);
    expect(profiles[0].path).toBe('profiles/Arkadia');
  });

  test('a folder without any of them finds nothing', () => {
    expect(findMudletProfiles([file('Arkadia/current/2024.xml')])).toEqual([]);
  });
});

describe('desktopOs', () => {
  test.each([
    ['Win32', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 'windows'],
    ['MacIntel', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'mac'],
    ['Linux x86_64', 'Mozilla/5.0 (X11; Linux x86_64)', 'linux'],
  ])('%s', (platform, userAgent, os) => {
    expect(desktopOs(platform, userAgent)).toBe(os);
  });
});
