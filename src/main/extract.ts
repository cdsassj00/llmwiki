import { readFileSync } from 'fs'
import { extname } from 'path'
import { createRequire } from 'module'

const require = createRequire(import.meta.url)

// 원본 문서에서 일반 텍스트를 추출한다.
// 무거운 파서(pdf-parse, mammoth)는 필요할 때만 lazy-require 한다.
export async function extractText(filePath: string): Promise<string> {
  const ext = extname(filePath).toLowerCase()

  switch (ext) {
    case '.txt':
    case '.md':
    case '.markdown':
    case '.csv':
    case '.json':
      return readFileSync(filePath, 'utf-8')

    case '.pdf': {
      const pdfParse = require('pdf-parse') as (b: Buffer) => Promise<{ text: string }>
      const data = await pdfParse(readFileSync(filePath))
      return data.text
    }

    case '.docx': {
      const mammoth = require('mammoth') as {
        extractRawText: (o: { path: string }) => Promise<{ value: string }>
      }
      const result = await mammoth.extractRawText({ path: filePath })
      return result.value
    }

    default:
      // 알 수 없는 형식은 UTF-8 텍스트로 시도
      return readFileSync(filePath, 'utf-8')
  }
}

export const SUPPORTED_EXTENSIONS = [
  'txt',
  'md',
  'markdown',
  'csv',
  'json',
  'pdf',
  'docx'
]
