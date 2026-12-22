import { constants } from 'node:fs'
import { access, link, lstat, mkdir, mkdtemp, rename, rmdir, unlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { EdgeTTS } from 'node-edge-tts'

const usage = `Usage:
  npm run speech -- --text "Коя е тази буква?" --output public/audio/bg/phrases/koya-e-tazi-bukva.mp3
  npm run speech -- --characters "АБВ012"

Options: --voice bg-BG-KalinaNeural  --force  --help`

async function exists(file) {
  try {
    await lstat(file)
    return true
  } catch (error) {
    if (error.code === 'ENOENT') return false
    throw error
  }
}

export async function generateSpeech(args, createTts = (options) => new EdgeTTS(options)) {
  const { values } = parseArgs({
    args,
    options: {
      text: { type: 'string' },
      output: { type: 'string' },
      characters: { type: 'string' },
      voice: { type: 'string', default: 'bg-BG-KalinaNeural' },
      force: { type: 'boolean', default: false },
      help: { type: 'boolean', default: false },
    },
  })
  if (values.help) {
    console.log(usage)
    return
  }

  const locale = /^([a-z]{2,3}-[A-Z]{2})-/.exec(values.voice)?.[1]
  if (!locale) throw new Error('Voice must include a locale, for example bg-BG-KalinaNeural.')

  let jobs
  if (values.characters !== undefined) {
    if (values.text !== undefined || values.output !== undefined || !values.characters) {
      throw new Error('--characters cannot be empty or combined with --text or --output.')
    }
    if (locale !== 'bg-BG') throw new Error('--characters requires a Bulgarian voice.')
    const characters = Array.from(values.characters.normalize('NFC'))
    if (characters.some((character) => !/^[АБВГДЕЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЬЮЯабвгдежзийклмнопрстуфхцчшщъьюя0-9]$/u.test(character))) {
      throw new Error('--characters accepts Bulgarian letters and digits only, without separators.')
    }
    jobs = characters.map((character) => ({
      text: character,
      output: path.join('public/audio/bg', /\d/.test(character) ? 'numbers' : 'letters', `${character.toLowerCase()}.mp3`),
    }))
    if (new Set(jobs.map((job) => job.output)).size !== jobs.length) {
      throw new Error('--characters contains duplicate output filenames.')
    }
  } else {
    if (!values.text?.trim() || !values.output || path.extname(values.output).toLowerCase() !== '.mp3') {
      throw new Error('Provide nonempty --text and an --output path ending in .mp3, or use --characters.')
    }
    jobs = [{ text: values.text, output: values.output }]
  }

  if (!values.force) {
    for (const job of jobs) {
      if (await exists(job.output)) throw new Error(`Output already exists: ${job.output}. Use --force to replace it.`)
    }
  }

  const tts = createTts({ voice: values.voice, lang: locale })
  for (const job of jobs) {
    const chunks = []
    for await (const chunk of tts.streamAudio(job.text)) {
      if (Buffer.isBuffer(chunk)) chunks.push(chunk)
    }
    const audio = Buffer.concat(chunks)
    if (!audio.length) throw new Error(`No audio received for ${job.output}.`)

    const parent = path.dirname(job.output)
    await mkdir(parent, { recursive: true })
    const temporaryDirectory = await mkdtemp(path.join(parent, '.speech-'))
    const temporaryFile = path.join(temporaryDirectory, 'audio.mp3')
    try {
      await writeFile(temporaryFile, audio)
      if (values.force) {
        await rename(temporaryFile, job.output)
      } else {
        await link(temporaryFile, job.output)
      }
    } finally {
      if (await exists(temporaryFile)) await unlink(temporaryFile)
      await rmdir(temporaryDirectory)
    }
    await access(job.output, constants.R_OK)
    console.log(`Created ${job.output} (${values.voice})`)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  generateSpeech(process.argv.slice(2)).catch((error) => {
    console.error(error.message)
    process.exitCode = 1
  })
}
