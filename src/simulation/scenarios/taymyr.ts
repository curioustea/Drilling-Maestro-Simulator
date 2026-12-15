import type { LocationScenario, PressureProfile, PressureProfilePoint } from '../../types/drilling.ts';
import { profileLayers } from '../pressureProfile.ts';

const point = (depthTVD: number, porePressureMpa: number, collapseGrad: number, fracGrad: number,
  lossOnsetGrad: number, confidence: PressureProfilePoint['confidence'] = 'MEDIUM'): PressureProfilePoint => ({
  depthTVD, porePressureMpa, collapseGrad, fracGrad, lossOnsetGrad, confidence,
  poreUncertainty: confidence === 'LOW' ? .05 : depthTVD >= 2700 ? .025 : .015,
  fracUncertainty: confidence === 'LOW' ? .07 : .04,
});
// 600 atm is approximated as 60.8 MPa, using standard atmosphere for the model.
const targetPressure = 60.795;
const targetGradient = targetPressure/(.00981*3300);
export const TAYMYR_PRESSURE: PressureProfile = { points: [
  point(0,0,1.06,1.65,1.55),
  point(1200,11.772,1.12,1.72,1.62),
  point(2400,23.544,1.15,1.83,1.68),
  point(2600,25.506,1.18,1.90,1.72),
  point(2700,31.7844,1.28,1.95,1.80),
  point(3100,36.4932,1.32,2.05,1.90),
  point(3150,42.56865,1.50,2.10,1.92,'LOW'),
  point(3200,48.6441,1.64,2.15,1.98,'LOW'),
  point(3250,54.71955,1.80,2.20,2.05,'LOW'),
  point(3300,targetPressure,1.94,2.26,2.12,'LOW'),
  point(3314,targetGradient*.00981*3314,1.94,2.26,2.12,'LOW'),
  point(3700,targetGradient*.00981*3700,1.95,2.30,2.14,'LOW'),
  point(4200,targetGradient*.00981*4200,1.95,2.34,2.18,'LOW'),
] };

export const TAYMYR_SCENARIO: LocationScenario = {
  id:'taymyr', name:'Месторождение на Таймыре', basin:'Енисей-Хатангский бассейн · Таймыр',
  description:'Глубокий нефтяной объект около 3300 м TVD и 60,8 МПа. Сначала зона повышенного давления, затем непрерывный рост АВПД на подходе к цели; планируйте утяжеление заранее.',
  targetHorizon:'Нефтенасыщенный пласт',
  targetDepthTVD:3300, kickoffDepthTVD:1800, targetHorizontalMD:400,
  targetWindowTVD:[3300,3314], budget:14500000, dayRate:600000,
  reservoirWaveAmplitude:3.5, reservoirWaveFrequency:.012,
  reservoirThicknessAmplitude:1.5, reservoirThicknessFrequency:.009,
  reservoirBaseLabel:'ГРАНИЦА ЦЕЛЕВОГО ПЛАСТА',
  initialEquipment:{topDrive:true,lwd:true,rss:true,bariteInventoryKg:30000},
  difficulty:{level:5,label:'Предельная',reason:'Самая глубокая проводка: 3300 м TVD, рост АВПД за 200 м и повышенная неопределённость. Поэтапно утяжеляйте раствор и контролируйте запас долота.'},
  pressureProfile:TAYMYR_PRESSURE,
  geologyNote:'Модель глубокого нефтяного объекта: целевая кровля около 3300 м TVD, давление порядка 60,8 МПа (эквивалент около 1,88 г/см³). Переход к повышенному давлению задан на 2600–2700 м, на 2700–3100 м коэффициент аномальности около 1,2, затем давление непрерывно растёт к цели. Коридор 14 м и его волнистость модельные, подошва цели — граница пласта. Литологические границы, FG, устойчивость, потери, неопределённость, режимы и экономика заданы для симуляции.',

  layers:profileLayers(TAYMYR_PRESSURE,[
    {id:'p_upper',name:'Верхний песчано-глинистый комплекс',topDepth:0,bottomDepth:600,pattern:'sand',hardness:1.9,baseGamma:65,color:'#91a8bb'},
    {id:'p_middle',name:'Промежуточный глинисто-алевритовый комплекс',topDepth:600,bottomDepth:1800,pattern:'clay',color:'#6d8093'},
    {id:'p_deep',name:'Глубокая песчано-глинистая толща',topDepth:1800,bottomDepth:2600,pattern:'shale',hardness:2.7,color:'#596b80'},
    {id:'p_transition',name:'Переход к повышенному пластовому давлению',topDepth:2600,bottomDepth:2700,pattern:'shale',hardness:2.8,baseGamma:100,color:'#4e6379'},
    {id:'p_elevated',name:'Интервал повышенного давления · Ка ≈ 1,2',topDepth:2700,bottomDepth:3100,pattern:'shale',hardness:2.8,color:'#455d75'},
    {id:'p_ramp',name:'Подход к целевому пласту · рост АВПД',topDepth:3100,bottomDepth:3300,pattern:'clay',hardness:2.9,baseGamma:105,color:'#354d66'},
    {id:'p_target',name:'Целевой нефтенасыщенный пласт',topDepth:3300,bottomDepth:3314,pattern:'oil',fluidType:'oil',isReservoir:true,hardness:2.6,baseGamma:24,color:'#c4a54b',description:'Модельный 14-метровый нефтенасыщенный пласт. Только проходка внутри него засчитывается в программу.'},
    {id:'p_separator',name:'Глинистый разделитель под целевым пластом',topDepth:3314,bottomDepth:3322,pattern:'clay',hardness:2.8,baseGamma:112,color:'#546576'},
    {id:'p_below',name:'Нижележащий песчано-глинистый комплекс',topDepth:3322,bottomDepth:4200,pattern:'shale',hardness:3,color:'#33485e',description:'Укрупнённая нижняя толща вне задания. Граница цели не означает достижение ВНК.'},
  ]),
};
