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

export interface Live2DModelCopy {
  name: string
  shortName: string
  greet: string
}

export interface Live2DMessages {
  speech: {
    tapHead: readonly string[]
    tapBody: readonly string[]
    tapCombo: readonly string[]
    greetings: {
      morning: string
      afternoon: string
      evening: string
      lateNight: string
    }
    welcomeBack: string
    rainEnabled: string
    rainDisabled: string
    darkModeEnabled: string
    darkModeDisabled: string
  }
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
    panelOpen: Live2DButtonCopy
    panelClose: Live2DButtonCopy
  }
  panel: {
    tabs: {
      expressions: string
      motions: string
      outfits: string
    }
    random: string
    loading: string
    empty: string
  }
}

export const DEFAULT_LIVE2D_LOCALE: Live2DLocale = 'zh-CN'

export const live2dMessages: Record<Live2DLocale, Live2DMessages> = {
  'zh-CN': {
    speech: {
      tapHead: [
        '……不要突然碰我的头发。',
        '头发乱了吗？真是的，别随便摸头。',
        '檐下的秋雨打湿了发梢吗……不用在意。',
        '……只有这一次，下不为例。',
        '希望よりも熱く、絶望よりも深いもの…！'
      ],
      tapBody: [
        '神无月的雨声很安静，正好适合静下心来读文章。',
        '有时间戳我，不如多看几行字吧。',
        '茶已经泡好了，趁热喝，别着凉。',
        '时间一直在流逝……不过，在这里可以慢一点。',
        '有什么想确认的事吗？我就在这里。'
      ],
      tapCombo: [
        '……你已经连续点了很多次了，到底想干什么？',
        '再这样捉弄我的话，我就把时间停下来了哦。',
        '真是拿你没办法……好吧，这次就原谅你。',
        '……稍微安静一会儿，文章还要继续看下去吧。'
      ],
      greetings: {
        morning: '早安。趁着清晨还没起风，先读一会儿书吧。',
        afternoon: '午安。窗外飘着细雨，适合静静翻几篇文章。',
        evening: '傍晚气温降下来了。灯亮着，慢慢看就好。',
        lateNight: '已经是深夜了……读完这一篇，早点去休息吧。'
      },
      welcomeBack: '回来了吗。今天也一起在这里听雨吧。',
      rainEnabled: '又起雨了呢……淅淅沥沥的，倒也不讨厌。',
      rainDisabled: '雨停了。偶尔放晴也不错。',
      darkModeEnabled: '夜色沉下来了。这个亮度，眼睛会舒服一些吧。',
      darkModeDisabled: '切回浅色了呢。和纸的色调很柔和。'
    },
    models: {
      '230102': {
        name: '女仆装',
        shortName: '女仆装',
        greet: '换好女仆装了。茶点已经备妥，请慢慢阅读。'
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
      panelOpen: {
        label: '选单',
        title: '展开表情、动作与换装选单',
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
        outfits: '换装'
      },
      random: '随机',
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
