import type { MatterItem } from '../../../shared/compile'

// Words printed in the book, in the book's language (not the app's).
const words = {
  en: {
    chapter: (n: string) => `Chapter ${n}`,
    sections: { front: 'Front matter', main: '', back: 'Back matter' },
    matter: {
      title: 'Title page',
      copyright: 'Copyright',
      dedication: 'Dedication',
      epigraph: 'Epigraph',
      toc: 'Contents',
      preface: 'Preface',
      foreword: 'Foreword',
      acknowledgements: 'Acknowledgements',
      appendix: 'Appendix',
      afterword: 'Afterword',
      about: 'About the author'
    }
  },
  ur: {
    chapter: (n: string) => `باب ${n}`,
    sections: { front: 'ابتدائیہ', main: '', back: 'ضمیمہ جات' },
    matter: {
      title: 'سرورق',
      copyright: 'حقوقِ اشاعت',
      dedication: 'انتساب',
      epigraph: 'سرنامہ',
      toc: 'فہرست',
      preface: 'دیباچہ',
      foreword: 'پیش لفظ',
      acknowledgements: 'اظہارِ تشکر',
      appendix: 'ضمیمہ',
      afterword: 'پس نوشت',
      about: 'مصنف کے بارے میں'
    }
  }
}
export const bookWords = (lang: string): (typeof words)['en'] =>
  lang === 'ur' ? words.ur : words.en

export const matterTitle = (item: MatterItem, lang: string): string =>
  item.title || bookWords(lang).matter[item.kind]
