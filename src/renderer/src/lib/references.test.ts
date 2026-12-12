import { describe, expect, it } from 'vitest'
import { citationNumbersAt, entryAt, parseReference, referencesSection, splitNumberedReferences, tidyReference, type PageText } from './references'

const t = (str: string, x: number, y: number, width = 200, height = 8): PageText => ({ str, x, y, width, height })

describe('entryAt', () => {
  it('reads a numbered entry that the link lands just above, and stops at the next number', () => {
    const items = [
      t('traceability from trace amounts,” in FOCS, 2015.', 67, 528.8),
      t('[16]', 49, 519.8, 13),
      t('M. Fredrikson, S. Jha, and T. Ristenpart, “Model inversion attacks that', 67.2, 519.8),
      t('exploit confidence information and basic countermeasures,” in CCS,', 67.2, 510.9),
      t('2015.', 67.2, 501.9, 20),
      t('[17]', 49, 492.9, 13),
      t('M. Fredrikson, E. Lantz, S. Jha', 67.2, 492.9)
    ]
    expect(entryAt(items, 612, { x: 48.96, y: 528.7 }, [])).toBe(
      '[16] M. Fredrikson, S. Jha, and T. Ristenpart, “Model inversion attacks that exploit confidence information and basic countermeasures,” in CCS, 2015.'
    )
  })

  it('keeps to the left column on a two-column page and ends at the next link target', () => {
    const items = [
      t('Carlini, N., Tramer, F., and Raffel, C. Extracting', 55, 700, 230, 10),
      t('Right column text that must not leak in.', 310, 700, 230, 10),
      t('training data from large language models. In USENIX', 65, 688, 220, 10),
      t('More right column text.', 310, 688, 230, 10),
      t('Security, 2021.', 65, 676, 60, 10),
      t('Chu, J., Sha, Z. Reconstruct your previous conversations.', 55, 664, 230, 10)
    ]
    expect(entryAt(items, 612, { x: 54, y: 712 }, [{ x: 54, y: 676 }])).toBe(
      'Carlini, N., Tramer, F., and Raffel, C. Extracting training data from large language models. In USENIX Security, 2021.'
    )
  })

  it('reads a whole line on a single-column page even when the link sits left of the middle', () => {
    const items = [t('Albert Gu and Tri Dao. Mamba: Linear-time sequence', 108, 500, 190, 10), t('modeling with selective state spaces, 2023.', 300, 500, 200, 10)]
    expect(entryAt(items, 612, { x: 108, y: 512 }, [])).toBe('Albert Gu and Tri Dao. Mamba: Linear-time sequence modeling with selective state spaces, 2023.')
  })

  it('ends an entry at a wider gap when there are no other targets to go by', () => {
    const items = [t('S. Biderman et al. Pythia: A suite for analyzing large', 108, 530.1, 300, 9), t('2023.', 118, 520.1, 20, 9), t('N. Carlini et al. Extracting training data.', 108, 501.8, 300, 9)]
    expect(entryAt(items, 612, { x: 83, y: 540 }, [])).toBe('S. Biderman et al. Pythia: A suite for analyzing large 2023.')
  })
})

describe('citationNumbersAt', () => {
  it('expands lists and ranges under the cursor', () => {
    expect(citationNumbersAt('as shown in [3, 7–9] and', 14)).toEqual([3, 7, 8, 9])
    expect(citationNumbersAt('as shown in [3, 7–9] and [12]', 27)).toEqual([12])
    expect(citationNumbersAt('as shown in [3] here', 2)).toBeNull()
  })
})

describe('numbered reference lists', () => {
  it('finds the section and splits entries in order, ignoring a stray bracket inside an entry', () => {
    const text = 'Intro cites [2]. References [1] A. Author. First paper [2] in it. 2020. [2] B. Author. Second paper. 2021.'
    const section = referencesSection(text)
    expect(section).not.toBeNull()
    const entries = splitNumberedReferences(section ?? '')
    expect(entries.get(1)).toBe('A. Author. First paper [2] in it. 2020.')
    expect(entries.get(2)).toBe('B. Author. Second paper. 2021.')
  })
})

describe('parseReference', () => {
  it('reads IEEE style with a quoted title', () => {
    expect(parseReference('[14] C. Dwork and M. Naor, “On the difficulties of disclosure prevention,” J. Privacy, vol. 2, 2010.')).toEqual({
      authors: 'C. Dwork and M. Naor',
      title: 'On the difficulties of disclosure prevention',
      rest: 'J. Privacy, vol. 2, 2010'
    })
  })

  it('reads "Surname, I." author lists followed by the title', () => {
    expect(parseReference('Mireshghallah, F., Goyal, K., and Shokri, R. Quantifying privacy risks of masked language models. In EMNLP, 2022.')).toMatchObject({
      authors: 'Mireshghallah, F., Goyal, K., and Shokri, R',
      title: 'Quantifying privacy risks of masked language models'
    })
  })

  it('reads "et al." and ACL style years', () => {
    expect(parseReference('N. Carlini et al. Extracting training data from large language models. In USENIX Security, 2021.')).toMatchObject({ authors: 'N. Carlini et al', title: 'Extracting training data from large language models' })
    expect(parseReference('Iz Beltagy, Kyle Lo, and Arman Cohan. 2019. Scibert: A pretrained language model for scientific text. arXiv preprint.')).toEqual({
      authors: 'Iz Beltagy, Kyle Lo, and Arman Cohan',
      title: 'Scibert: A pretrained language model for scientific text',
      rest: '2019 arXiv preprint'
    })
  })

  it('does not mistake a middle initial for the end of the authors', () => {
    expect(parseReference('Michael M. Grynbaum and Ryan Mac. The times sues openai over a.i. use of work. https://example.com')).toMatchObject({ authors: 'Michael M. Grynbaum and Ryan Mac' })
  })

  it('gives up rather than guessing on text that is not a reference', () => {
    expect(parseReference('13')).toEqual({ authors: null, title: null, rest: null })
  })
})

describe('tidyReference', () => {
  it('mends words broken across lines', () => {
    expect(tidyReference('detail- ed mod- els , here')).toBe('detailed models, here')
  })
})
