export type Live2DLocale = 'zh-CN'

export type Live2DModelId = '230102' | '230101' | '200253'

export interface Live2DModelConfig {
  id: Live2DModelId
  path: string
  scale?: number
  position?: [x: number, y: number]
}

export const DEFAULT_LIVE2D_MODEL_ID: Live2DModelId = '230102'

export const LIVE2D_MODELS: readonly Live2DModelConfig[] = [
  {
    id: '230102',
    path: '/models/230102/model.model3.json',
    scale: 1,
    position: [0, 0]
  },
  {
    id: '230101',
    path: '/models/230101/model.model3.json',
    scale: 1,
    position: [0, 0]
  },
  {
    id: '200253',
    path: '/models/200253/model.model3.json',
    scale: 1,
    position: [0, 0]
  }
]

export function isLive2DModelId(value: string | null): value is Live2DModelId {
  return LIVE2D_MODELS.some((m) => m.id === value)
}

export function getLive2DModelConfig(id: Live2DModelId): Live2DModelConfig {
  return LIVE2D_MODELS.find((m) => m.id === id) ?? LIVE2D_MODELS[0]
}

export interface Live2DButtonCopy {
  label: string
  title: string
  ariaLabel: string
}

export interface Live2DSpeechLine {
  id: string
  text: string
  audio?: string
  expression?: string | readonly string[]
  motion?: string | readonly string[]
}

export type Live2DSpeechEntry = string | Live2DSpeechLine

export interface Live2DVoiceClip extends Live2DSpeechLine {
  title: string
  audio: string
  subtitleJa?: string
}

export interface Live2DModelCopy {
  name: string
  shortName: string
  greet: Live2DSpeechEntry
}

export interface Live2DMessages {
  speech: {
    tapHead: readonly Live2DSpeechEntry[]
    tapBody: readonly Live2DSpeechEntry[]
    tapCombo: readonly Live2DSpeechEntry[]
    greetings: {
      morning: Live2DSpeechEntry
      afternoon: Live2DSpeechEntry
      evening: Live2DSpeechEntry
      lateNight: Live2DSpeechEntry
    }
    welcomeBack: Live2DSpeechEntry
    rainEnabled: Live2DSpeechEntry
    rainDisabled: Live2DSpeechEntry
    darkModeEnabled: Live2DSpeechEntry
    darkModeDisabled: Live2DSpeechEntry
  }
  voices: readonly Live2DVoiceClip[]
  models: Record<Live2DModelId, Live2DModelCopy>
  expressionLabels: Record<string, string>
  motionLabels: Record<string, string>
  toggle: {
    show: Live2DButtonCopy
    hide: Live2DButtonCopy
  }
  toolbar: {
    expression: Live2DButtonCopy
    motion: Live2DButtonCopy
    switchOutfit: Live2DButtonCopy
    voiceOn: Live2DButtonCopy
    voiceOff: Live2DButtonCopy
    panelOpen: Live2DButtonCopy
    panelClose: Live2DButtonCopy
  }
  panel: {
    tabs: {
      expressions: string
      motions: string
      outfits: string
      voices: string
    }
    random: string
    stop: string
    loading: string
    empty: string
  }
}

export const DEFAULT_LIVE2D_LOCALE: Live2DLocale = 'zh-CN'

const HOMURA_VOICE_CLIPS: readonly Live2DVoiceClip[] = [
  {
    id: '01_happy',
    title: '开心・端茶微笑',
    text: '呵呵……你又来了呢。你愿意在这里悠闲地度过时光，我真的很开心。来，刚泡好的红茶，请慢用。',
    subtitleJa:
      'ふふ……また来てくれたのね。あなたがここでゆっくり過ごしてくれると、私、本当に嬉しいわ。さあ、淹れたての紅茶よ。どうぞ、召し上がれ。',
    audio: '/voices/homura/01_happy.mp3',
    expression: ['011', '000'],
    motion: '200'
  },
  {
    id: '02_excited',
    title: '兴奋・分享新文章',
    text: '啊、等等！就在刚刚，新文章才刚发布呢！我一直好期待拿给你看！快点，我们一起来看吧？',
    subtitleJa:
      'あっ、待って！ちょうど今、新しい記事が公開されたばかりなの！私、ずっとあなたに見せたくて楽しみにしていたのよ！ほら、早く一緒に見ましょう？',
    audio: '/voices/homura/02_excited.mp3',
    expression: ['011', '051'],
    motion: '200'
  },
  {
    id: '03_sad',
    title: '难过・目送离开',
    text: '……已经要走了呢。好不容易换上女仆装一直等着的……你不在的话，这个页面显得有点太宽敞了。',
    subtitleJa:
      '……もう、行ってしまうのね。せっかくメイド服に着替えて、ずっと待っていたのに……あなたがいないと、このページは少し、広すぎるわ。',
    audio: '/voices/homura/03_sad.mp3',
    expression: ['031', '030'],
    motion: '300'
  },
  {
    id: '04_crying',
    title: '哭泣・漫长等待',
    text: '对不起……明明在主人面前，真是太难看了呢……呜……总觉得无论等多久都不会有人来……我好害怕……求你了，别再丢下我一个人了……',
    subtitleJa:
      'ごめんなさい……ご主人様の前なのに、みっともないわよね……うっ……何度待っても、誰も来ない気がして……怖かったの……お願い、もう私を一人にしないで……',
    audio: '/voices/homura/04_crying.mp3',
    expression: ['063', '031', '030'],
    motion: '400'
  },
  {
    id: '05_welcome',
    title: '欢迎・女仆装招待',
    text: '欢迎来到这个博客。……欢迎回来，主人。关于这身女仆装……如果能别深究的话我会很感激的。',
    subtitleJa:
      'ようこそ、このブログへ。……おかえりなさいませ、ご主人様。このメイド服については、あまり深く聞かないでくれると助かるわ。',
    audio: '/voices/homura/05_welcome.mp3',
    expression: ['000', '011'],
    motion: '100'
  },
  {
    id: '06_flustered',
    title: '害羞抗议・被戳到',
    text: '等、等一下！你在碰哪里啊！虽、虽然穿着女仆装，可没答应连这种事也要服侍……才没有呢……',
    subtitleJa:
      'ちょ、ちょっと！どこを触っているのよ！メ、メイドだからって、そんなことまで奉仕する約束は……してないんだから……。',
    audio: '/voices/homura/06_flustered.mp3',
    expression: ['051', '020'],
    motion: '400'
  }
]

const VOICE_BY_ID = Object.fromEntries(
  HOMURA_VOICE_CLIPS.map((clip) => [clip.id, clip])
) as Record<string, Live2DVoiceClip>

export const live2dMessages: Record<Live2DLocale, Live2DMessages> = {
  'zh-CN': {
    speech: {
      tapHead: [VOICE_BY_ID['06_flustered'], VOICE_BY_ID['01_happy']],
      tapBody: [
        VOICE_BY_ID['01_happy'],
        VOICE_BY_ID['02_excited'],
        VOICE_BY_ID['05_welcome']
      ],
      tapCombo: [
        VOICE_BY_ID['06_flustered'],
        VOICE_BY_ID['03_sad'],
        VOICE_BY_ID['04_crying']
      ],
      greetings: {
        morning: VOICE_BY_ID['05_welcome'],
        afternoon: VOICE_BY_ID['01_happy'],
        evening: VOICE_BY_ID['05_welcome'],
        lateNight: VOICE_BY_ID['03_sad']
      },
      welcomeBack: VOICE_BY_ID['01_happy'],
      rainEnabled: '又起雨了呢……淅淅沥沥的，倒也不讨厌。',
      rainDisabled: '雨停了。偶尔放晴也不错。',
      darkModeEnabled: '夜色沉下来了。这个亮度，眼睛会舒服一些吧。',
      darkModeDisabled: '切回浅色了呢。和纸的色调很柔和。'
    },
    voices: HOMURA_VOICE_CLIPS,
    models: {
      '230102': {
        name: '女仆装',
        shortName: '女仆装',
        greet: VOICE_BY_ID['05_welcome']
      },
      '230101': {
        name: '私服（scene0）',
        shortName: '私服',
        greet: '换回平时的私服了。这样行动起来更自在些。'
      },
      '200253': {
        name: '黑连衣裙',
        shortName: '黑连衣裙',
        greet: '这身黑裙……嗯，很合身。继续看刚才的文章吧。'
      }
    },
    expressionLabels: {
      '000': '平静',
      '011': '微笑',
      '020': '生气',
      '030': '失落',
      '031': '忧郁',
      '051': '惊讶',
      '060': '无奈',
      '063': '绝望'
    },
    motionLabels: {
      '000': '待机',
      '001': '静候',
      '100': '问候',
      '101': '轻晃',
      '200': '欣喜',
      '300': '思索',
      '400': '感叹'
    },
    toggle: {
      show: {
        label: '看板娘',
        title: '唤出看板娘',
        ariaLabel: '显示 Live2D 看板娘'
      },
      hide: {
        label: '收起',
        title: '收起看板娘',
        ariaLabel: '隐藏 Live2D 看板娘'
      }
    },
    toolbar: {
      expression: {
        label: '表情',
        title: '随机切换表情',
        ariaLabel: '随机切换表情'
      },
      motion: {
        label: '动作',
        title: '随机播放动作',
        ariaLabel: '随机播放动作'
      },
      switchOutfit: {
        label: '换装',
        title: '切换服装',
        ariaLabel: '切换晓美焰服装'
      },
      voiceOn: {
        label: '语音开',
        title: '关闭语音配音',
        ariaLabel: '关闭 Live2D 语音配音'
      },
      voiceOff: {
        label: '静音',
        title: '开启语音配音',
        ariaLabel: '开启 Live2D 语音配音'
      },
      panelOpen: {
        label: '选单',
        title: '展开表情、动作、换装与语音选单',
        ariaLabel: '展开 Live2D 互动选单'
      },
      panelClose: {
        label: '选单',
        title: '收起互动选单',
        ariaLabel: '收起 Live2D 互动选单'
      }
    },
    panel: {
      tabs: {
        expressions: '表情',
        motions: '动作',
        outfits: '换装',
        voices: '语音'
      },
      random: '随机',
      stop: '停止',
      loading: '换装中…',
      empty: '暂无可用项目'
    }
  }
}

export function getLive2DMessages(
  locale: Live2DLocale = DEFAULT_LIVE2D_LOCALE
): Live2DMessages {
  return live2dMessages[locale] ?? live2dMessages[DEFAULT_LIVE2D_LOCALE]
}

export function getExpressionLabel(
  id: string,
  messages: Live2DMessages
): string {
  const code = id.match(/(\d{3})/)?.[1]
  if (code && messages.expressionLabels[code]) {
    return messages.expressionLabels[code]
  }
  return id.replace(/\.exp3\.json$/i, '')
}

export function getMotionLabel(
  file: string,
  index: number,
  messages: Live2DMessages
): string {
  const code = file.match(/(\d{3})/)?.[1]
  if (code && messages.motionLabels[code]) {
    return messages.motionLabels[code]
  }
  return `#${index + 1}`
}
