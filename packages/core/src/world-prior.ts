/**
 * What the world already measured, and the three things it never measured for us.
 *
 * The brief was "let the AI learn from data across the world, then scope it to
 * Koh Sichang and widen to Thailand". Taken literally that means training on
 * scraped numbers, which this repository cannot do honestly: every other module
 * here refuses to print a figure it cannot source (`esg.ts` - NO CARBON FIGURE;
 * `coastal-intelligence.ts` - forecasts can never award points), and a trained
 * weight is the least sourceable number there is.
 *
 * So the world does not teach this system. IT LENDS IT A PRIOR, and Koh Sichang
 * corrects it. The prior is what somebody else measured somewhere else; the
 * correction is `proofs.weight_kg`, which is still the only number in this
 * product that came off a scale. The gap between the two is the only thing we
 * will ever know that a literature review does not.
 *
 * THE FINDING OF THE FIRST SEARCH ROUND IS THAT THREE OF FIVE PRIORS DO NOT
 * EXIST IN USABLE FORM, and they are kept here anyway:
 *
 *   - plastic's share of Thai municipal waste is DISPUTED - 28.13%, 12% and
 *     11.25% all trace to the Pollution Control Department through different
 *     documents and different years. Showing one of them is choosing a side
 *     silently, which is what `docs/88` already refused to do with the
 *     incinerator's 6 / 10 / 3-4 tonnes.
 *   - the fraction of island waste that reaches the sea has NO THAI FIGURE at
 *     all. Meijer and Jambeck are global. This absence is the reason the drift
 *     model exists, and the reason the drift model must never be relabelled a
 *     leakage estimate.
 *   - Thailand's greenhouse-gas organisation publishes emission factors PER
 *     LITRE of fuel and PER TONNE-KILOMETRE of freight, not per passenger-
 *     kilometre. Converting one to the other needs a fuel-consumption figure
 *     and an occupancy figure we do not have, and inventing either is exactly
 *     how `low-carbon.ts` would start paying Green Points for a guess.
 *
 * An absent prior is a VALUE here, not a missing field. It renders, it carries
 * its sources, and it says what it would take to fill it. A system that hides
 * the three gaps looks finished and is worth less than one that names them.
 *
 * `readInFull` is the uncomfortable field. It is false on every figure below,
 * because these came from search summaries of the sources rather than from
 * somebody on this team opening the paper and reading the number in it. The
 * same honesty that made `indicator.ts` date every rule reading applies here:
 * a cited number nobody opened is a number nobody has checked. The flag is the
 * to-do list, kept in code where it cannot be forgotten, instead of a comment
 * promising to verify later.
 *
 * A SECOND, HARDER SEARCH ROUND CLOSED TWO OF THE THREE GAPS AND WIDENED THE
 * ONE THAT MATTERED. Thailand does have a published land-to-ocean leakage
 * FRACTION - about 7% of plastic generated in 2019, down from 29% in 2000 -
 * but its national leakage TONNAGE is quoted anywhere between 9.3 and 370
 * thousand tonnes a year by four institutions, a fortyfold spread that no
 * single figure can represent. And a passenger-kilometre emission factor does
 * exist, in the United Kingdom, for a fleet of roll-on ferries that has
 * nothing in common with a wooden boat crossing twelve kilometres of the Gulf.
 * Both are recorded as what they are: a number from somewhere else.
 *
 * ONE SEARCH CAME BACK EMPTY IN A WAY WORTH KEEPING. No published study was
 * found that tests a beach-litter drift hindcast against the weight of rubbish
 * later collected from those beaches. The nearest work uses particle output as
 * one feature inside a machine-learning regression, or validates against a
 * single surface drifter, or against in-situ litter densities rather than
 * cleanup records. That is not proof the method is new - an absent search
 * result never is - but it is the reason `coastal-calibration.ts` had to invent
 * its own joining rule instead of citing somebody else's.
 *
 * NOTHING IN THIS FILE MAY AWARD A POINT. A prior describes a population; a
 * point describes a person, and only a named host verifying one piece of
 * evidence can mint one. See `fence.ts` on why that line is the product.
 */

import type { Bilingual } from './types.ts';

/**
 * How much the world actually knows about one quantity.
 *
 * `band` is not a confidence interval. It is the span of the published figures
 * we found, whose methods differ, so the width says how much the literature
 * disagrees - not how uncertain any one study was.
 */
export type PriorKind =
  /** Several figures that agree on an order of magnitude. Usable as a range. */
  | 'band'
  /** Several figures that contradict each other. Every one is shown, none is chosen. */
  | 'disputed'
  /** Nothing applicable was published. The gap is the content. */
  | 'absent';

export interface PriorSource {
  /** Who measured or published it. */
  org: string;
  /** The year of the figure, not of the document quoting it. 0 when unclear. */
  year: number;
  /** Where a judge can check it. */
  url: string;
  /** The population it was measured on, in its own terms. */
  measuredOn: string;
  /**
   * True only once somebody on this team opened this source and read the
   * figure in it. False means the figure arrived through a summary.
   */
  readInFull: boolean;
}

export interface PriorFigure {
  value: number;
  source: PriorSource;
  /** Why this figure differs from its neighbours, when that is known. */
  note: Bilingual;
}

export interface WorldPrior {
  key: PriorKey;
  label: Bilingual;
  /** The unit the figures are in. An absent prior still declares one. */
  unit: string;
  kind: PriorKind;
  /** Set only when kind is 'band'. The span of published figures. */
  band: { low: number; high: number } | null;
  /** Every figure found, each carrying its own source. Empty when absent. */
  figures: readonly PriorFigure[];
  /** Sources that frame the question without giving a usable figure. */
  context: readonly PriorSource[];
  /**
   * Whether this transfers to a six-kilometre Thai island, said plainly.
   * The most important field in the record and the easiest one to leave out.
   */
  transfer: Bilingual;
  /** What would have to happen for this prior to stop being a prior. */
  closes: Bilingual;
}

export type PriorKey =
  | 'tourist_waste_kg_per_day'
  | 'plastic_share_of_msw'
  | 'ocean_leakage_fraction'
  | 'reward_scheme_capture_rate'
  | 'travel_emission_per_passenger_km'
  | 'cleanup_kg_per_volunteer'
  | 'island_waste_diversion_rate';

export const PRIORS: readonly WorldPrior[] = [
  {
    key: 'tourist_waste_kg_per_day',
    label: {
      en: 'Solid waste generated per tourist per day',
      th: 'ขยะมูลฝอยที่นักท่องเที่ยวสร้างต่อคนต่อวัน',
      zh: '游客人均每日产生的固体废物',
    },
    unit: 'kg/tourist/day',
    kind: 'band',
    band: { low: 1.1, high: 2.7 },
    figures: [
      {
        value: 2.7,
        source: {
          org: 'Stakeholder collaboration for solid waste management in a small tourism island (Koh Phayam)',
          year: 2021,
          url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC10370731/',
          measuredOn: 'Koh Phayam, a small Thai island; extrapolated from business waste records and 2019 arrival counts',
          readInFull: false,
        },
        note: {
          en: 'The closest published analogue to Koh Sichang, and an extrapolation rather than a measurement.',
          th: 'ใกล้เคียงเกาะสีชังที่สุดในงานที่ตีพิมพ์ และเป็นการประมาณจากข้อมูลธุรกิจ ไม่ใช่การชั่งจริง',
          zh: '已发表研究中最接近锡昌岛的个案，且是依商业废物记录推算，而非实际称重',
        },
      },
      {
        value: 1.7,
        source: {
          org: 'Waste Composition Evaluation for Solid Waste Management Guideline in Highland Rural Tourist Area in Thailand',
          year: 0,
          url: 'https://ph01.tci-thaijo.org/index.php/aer/article/download/106091/125065',
          measuredOn: 'highland rural tourist areas in northern Thailand',
          readInFull: false,
        },
        note: {
          en: 'Inland and highland. Nothing about it is coastal.',
          th: 'เป็นพื้นที่สูงในแผ่นดิน ไม่มีส่วนใดเป็นชายฝั่ง',
          zh: '内陆高地地区，没有任何一处是海岸',
        },
      },
      {
        value: 1.67,
        source: {
          org: 'Low-carbon municipal solid waste management, cultural tourism destination in Nan, Thailand',
          year: 0,
          url: 'https://www.researchgate.net/publication/375475133_Low-carbon_municipal_solid_waste_management_using_bio-based_solutions_and_community_participation_The_case_study_of_cultural_tourism_destination_in_Nan_Thailand',
          measuredOn: 'Nan province cultural tourism site; reported as a 1.1-1.67 range',
          readInFull: false,
        },
        note: {
          en: 'The upper end of a range whose lower end, 1.1, sets the floor of the band.',
          th: 'ปลายสูงของช่วง 1.1-1.67 ซึ่งปลายล่างคือพื้นของช่วงในแฟ้มนี้',
          zh: '1.1–1.67 区间的上限，其下限 1.1 即本文件区间的下界',
        },
      },
    ],
    context: [
      {
        org: 'Solid Waste Management and Marine Litter in the Koh Rong Archipelago (Fauna & Flora / ProBlue)',
        year: 2022,
        url: 'https://www.fauna-flora.org/wp-content/uploads/2023/05/FFI-ProBlue_2022_Solid-waste-management-marine-litter-Koh-Rong.pdf',
        measuredOn: 'Cambodian islands; cites a Thai case study at 1.74 kg/tourist/day',
        readInFull: false,
      },
    ],
    transfer: {
      en: 'Usable as a range and never as a figure. Koh Sichang takes day-trippers off a ferry, '
        + 'not resort guests staying a week, and a visitor who eats one meal on the island cannot '
        + 'generate what a guest staying overnight does. The band is a sanity check against the '
        + "island's own 15-17 tonnes a day, not a substitute for it.",
      th: 'ใช้เป็นช่วงได้ ใช้เป็นตัวเลขเดียวไม่ได้ เกาะสีชังรับคนลงเรือมาเที่ยววันเดียว '
        + 'ไม่ใช่แขกรีสอร์ตที่พักเป็นสัปดาห์ คนที่กินข้าวมื้อเดียวบนเกาะสร้างขยะไม่เท่าคนค้างคืน '
        + 'ช่วงนี้ใช้ตรวจความสมเหตุสมผลของเลข 15-17 ตัน/วัน ไม่ใช่ใช้แทนเลขนั้น',
      zh: '可作区间使用，不可当作单一数值。锡昌岛接的是下船一日游的客人，不是住一周的度假村住客；在岛上只吃一餐的人，产生的垃圾不等于过夜住客。此区间用于检验每日 15–17 吨这个数字是否合理，而不是取代它',
    },
    closes: {
      en: 'A ferry arrival count for one week beside the weighbridge total for the same week.',
      th: 'ยอดคนลงเรือหนึ่งสัปดาห์ วางข้างน้ำหนักขยะที่ชั่งได้ในสัปดาห์เดียวกัน',
      zh: '一周的渡轮上岛人数，与同一周过秤的垃圾重量并列',
    },
  },
  {
    key: 'plastic_share_of_msw',
    label: {
      en: "Plastic's share of Thai municipal solid waste",
      th: 'สัดส่วนพลาสติกในขยะมูลฝอยชุมชนของไทย',
      zh: '塑料在泰国城市生活垃圾中的占比',
    },
    unit: 'fraction of MSW by weight',
    kind: 'disputed',
    band: null,
    figures: [
      {
        value: 0.2813,
        source: {
          org: 'Thailand Taxonomy, Waste Management Sector (Bank of Thailand), citing PCD 2024a',
          year: 2021,
          url: 'https://www.bot.or.th/content/dam/bot/financial-innovation/sustainable-finance/green/taxonomy/06_EN_Thailand_Taxonomy-Waste_Management_Sector.pdf',
          measuredOn: 'national MSW composition; 47.84% organic, 28.13% plastic, 6.27% paper',
          readInFull: false,
        },
        note: {
          en: 'A composition study, so the denominator is sampled waste rather than national tonnage.',
          th: 'เป็นการศึกษาองค์ประกอบ ตัวหารคือขยะที่สุ่มเก็บ ไม่ใช่ปริมาณทั้งประเทศ',
          zh: '这是成分研究，分母是抽样垃圾，而非全国总量',
        },
      },
      {
        value: 0.12,
        source: {
          org: 'Evaluating Sustainable Plastic Bag Recycling Using Multi-Criteria Decision Making (MDPI Sustainability)',
          year: 2024,
          url: 'https://www.mdpi.com/2071-1050/17/21/9366',
          measuredOn: '27.2 million tonnes of national MSW in 2024, of which 12% plastic',
          readInFull: false,
        },
        note: {
          en: 'A share of national tonnage, which is a different denominator from the composition study.',
          th: 'เป็นสัดส่วนของปริมาณทั้งประเทศ ตัวหารต่างจากการศึกษาองค์ประกอบ',
          zh: '这是全国总量的占比，分母与成分研究不同',
        },
      },
      {
        value: 0.1125,
        source: {
          org: 'Thailand Taxonomy, Waste Management Sector (Bank of Thailand), citing PCD',
          year: 2023,
          url: 'https://www.bot.or.th/content/dam/bot/financial-innovation/sustainable-finance/green/taxonomy/06_EN_Thailand_Taxonomy-Waste_Management_Sector.pdf',
          measuredOn: 'single-use plastics only, as a share of total MSW; about 25% of it sorted and recycled',
          readInFull: false,
        },
        note: {
          en: 'Single-use plastics alone, so it is a subset of the other two and not a rival to them.',
          th: 'นับเฉพาะพลาสติกใช้ครั้งเดียว เป็นส่วนย่อยของสองค่าแรก ไม่ใช่ค่าที่ขัดกัน',
          zh: '只计一次性塑料，是前两个数值的子集，并非与它们相互矛盾',
        },
      },
    ],
    context: [],
    transfer: {
      en: 'None of the three is coastal, and none is an island. A day-trip island almost certainly '
        + 'runs plastic-heavier than the national mix - drink bottles and food containers rather than '
        + 'garden waste - and no published figure says by how much. Show all three or none, the way '
        + "docs/88 shows the incinerator's three capacities side by side.",
      th: 'ทั้งสามค่าไม่ใช่พื้นที่ชายฝั่ง และไม่ใช่เกาะ เกาะที่คนมาเที่ยววันเดียวแทบแน่นอนว่ามีสัดส่วนพลาสติกสูงกว่าค่าเฉลี่ยประเทศ '
        + 'เพราะเป็นขวดน้ำกับกล่องอาหาร ไม่ใช่เศษกิ่งไม้ และไม่มีงานไหนบอกว่าสูงกว่าเท่าไหร่ '
        + 'ต้องแสดงทั้งสามค่า หรือไม่แสดงเลย แบบเดียวกับที่ docs/88 วางศักยภาพเตาเผาสามตัวเลขไว้ข้างกัน',
      zh: '三个数值都不是海岸地区，也都不是海岛。一日游海岛的塑料占比几乎肯定高于全国平均——是水瓶和餐盒，不是园林枝叶——而没有任何已发表数字说明高出多少。要么三个一起列出，要么都不列，正如 docs/88 把焚化炉的三个处理能力并排摆出',
    },
    closes: {
      en: 'One composition sample taken on the island, sorted and weighed by category.',
      th: 'การสุ่มองค์ประกอบขยะหนึ่งครั้งบนเกาะ คัดแยกและชั่งแยกประเภท',
      zh: '在岛上做一次垃圾成分抽样，分类并分别称重',
    },
  },
  {
    key: 'ocean_leakage_fraction',
    label: {
      en: 'Fraction of mismanaged waste that reaches the sea',
      th: 'สัดส่วนขยะที่จัดการไม่ถูกต้อง ซึ่งไปถึงทะเล',
      zh: '管理不当的废物中最终进入海洋的比例',
    },
    unit: 'fraction of generated plastic, or kilotonnes per year',
    kind: 'disputed',
    band: null,
    figures: [
      {
        value: 0.07,
        source: {
          org: 'Effective reduction of land-to-ocean plastic leakage in Thailand from 2000 to 2019 (Resources, Conservation and Recycling)',
          year: 2019,
          url: 'https://www.sciencedirect.com/science/article/abs/pii/S0921344923003385',
          measuredOn: 'Thailand, national; leakage fell from 0.60 Mt in 2000 to 0.37 Mt in 2019, which is 29% down to 7% of plastic generated',
          readInFull: false,
        },
        note: {
          en: 'The only Thai leakage FRACTION found, and the only one of these four that is a rate rather than a tonnage. It is also a trend, which matters more than its level: the direction is down.',
          th: 'สัดส่วนการรั่วไหลของไทยค่าเดียวที่พบ และเป็นค่าเดียวในสี่ค่านี้ที่เป็นอัตรา ไม่ใช่ปริมาณ และมันเป็นแนวโน้ม ซึ่งสำคัญกว่าระดับ — ทิศทางคือลดลง',
          zh: '所找到的唯一一个泰国泄漏比例，也是这四个数值中唯一一个是比率而非总量的。它同时是一条趋势，而趋势比水平更重要——方向是下降',
        },
      },
      {
        value: 370,
        source: {
          org: 'Effective reduction of land-to-ocean plastic leakage in Thailand from 2000 to 2019 (Resources, Conservation and Recycling)',
          year: 2019,
          url: 'https://www.sciencedirect.com/science/article/abs/pii/S0921344923003385',
          measuredOn: 'Thailand, national; 0.37 million tonnes per year',
          readInFull: false,
        },
        note: {
          en: 'The same study in kilotonnes, so it is one source and not two.',
          th: 'งานเดียวกันในหน่วยกิโลตัน จึงเป็นแหล่งเดียว ไม่ใช่สองแหล่ง',
          zh: '同一研究以千吨为单位的表述，因此是一个来源，不是两个',
        },
      },
      {
        value: 336,
        source: {
          org: 'National Guidance for Plastic Pollution Hotspotting and Shaping Action, Thailand (IUCN / Life Cycle Initiative)',
          year: 2020,
          url: 'https://plastichotspotting.lifecycleinitiative.org/wp-content/uploads/2020/11/Thailand_Final-report_2020_11_03_SMALL.pdf',
          measuredOn: 'Thailand, national; about 4.8 kg per person per year, with a regional hotspot map',
          readInFull: false,
        },
        note: {
          en: 'Close to the peer-reviewed figure, and the only source here that maps hotspots regionally.',
          th: 'ใกล้กับค่าที่ผ่านการตรวจทาน และเป็นแหล่งเดียวในนี้ที่ทำแผนที่จุดวิกฤตระดับภูมิภาค',
          zh: '接近经同行评审的数值，也是此处唯一按区域绘制热点图的来源',
        },
      },
      {
        value: 51,
        source: {
          org: 'SEA circular (UNEP / COBSEA), Thailand country page',
          year: 0,
          url: 'https://www.sea-circular.org/country/thailand/',
          measuredOn: 'Thailand; about 51,000 tonnes a year of uncollected or improperly disposed plastic washing into the sea',
          readInFull: false,
        },
        note: {
          en: 'Roughly a seventh of the peer-reviewed figure, from a programme summary rather than a study.',
          th: 'ประมาณหนึ่งในเจ็ดของค่าที่ผ่านการตรวจทาน มาจากสรุปโครงการ ไม่ใช่งานวิจัย',
          zh: '约为经同行评审数值的七分之一，出自项目摘要而非研究',
        },
      },
      {
        value: 9.3,
        source: {
          org: 'Plastic Waste Material Flow Analysis for Thailand, summary report (World Bank)',
          year: 0,
          url: 'https://documents1.worldbank.org/curated/en/099515103152238081/pdf/P17099409744b50fc09e7208a58cb52ae8a.pdf',
          measuredOn: 'Thailand; 9.3 kilotonnes discharged to the marine environment annually, a footprint of 0.4 kg per capita per year',
          readInFull: false,
        },
        note: {
          en: 'The floor, and forty times below the ceiling. A material-flow discharge estimate is not the same quantity as a leakage estimate, which is most of the gap.',
          th: 'ค่าต่ำสุด และต่ำกว่าค่าสูงสุดสี่สิบเท่า การประมาณการปล่อยจากแบบจำลองการไหลของวัสดุ ไม่ใช่ปริมาณเดียวกับการรั่วไหล ซึ่งอธิบายช่องว่างได้เกือบทั้งหมด',
          zh: '下限，比上限低四十倍。物质流模型的排放估算与泄漏估算并非同一个量，这解释了绝大部分差距',
        },
      },
    ],
    context: [
      {
        org: 'Meijer et al., More than 1000 rivers account for 80% of global riverine plastic emissions into the ocean',
        year: 2021,
        url: 'https://library.sprep.org/sites/default/files/2022-11/global-river-plastic-emission.pdf',
        measuredOn: 'global river basins; riverine emission 0.8-2.7 Mt/yr, and under 2% of leaked plastic reaching the marine environment, varying widely by basin',
        readInFull: false,
      },
      {
        org: 'Jambeck et al., Plastic waste inputs from land into the ocean (method summarised)',
        year: 2015,
        url: 'https://nap.nationalacademies.org/resource/other/dels/plastics-in-the-ocean/',
        measuredOn: 'populations within 50 km of a coast in 192 countries; about 8 Mt/yr entering the ocean',
        readInFull: false,
      },
    ],
    transfer: {
      en: 'The fraction transfers; the tonnage does not. Seven per cent is a national average across '
        + 'a country with a 3,000-kilometre coast and the Chao Phraya running through it, and every '
        + 'one of these figures is national - not one is an island, a province or a district. Koh '
        + "Sichang's problem also runs the other way: the Thailand Environment Institute reports "
        + 'debris ARRIVING from the river mouths all year, which no leakage rate describes. The '
        + 'fortyfold spread between the World Bank and the peer-reviewed estimate is the honest '
        + 'headline, and a pitch that quotes one of them without the other is choosing its own number. '
        + 'The hourly particle run exists because of this gap, and must never be relabelled a leakage '
        + 'estimate: it models where floating things go, never how much leaked.',
      th: 'สัดส่วนโอนมาใช้ได้ ปริมาณโอนมาใช้ไม่ได้ เจ็ดเปอร์เซ็นต์เป็นค่าเฉลี่ยของประเทศที่มีชายฝั่งสามพันกิโลเมตรและมีแม่น้ำเจ้าพระยาไหลผ่าน '
        + 'และทุกค่าในนี้เป็นระดับชาติ ไม่มีค่าไหนเป็นเกาะ จังหวัด หรืออำเภอ '
        + 'ปัญหาของเกาะสีชังยังวิ่งกลับทาง — สถาบันสิ่งแวดล้อมไทยระบุว่าขยะ "ลอยเข้ามา" จากปากแม่น้ำตลอดปี ซึ่งอัตราการรั่วไหลไม่ได้อธิบาย '
        + 'ช่องว่างสี่สิบเท่าระหว่างธนาคารโลกกับงานที่ผ่านการตรวจทานคือพาดหัวที่ซื่อสัตย์ '
        + 'และการพิตช์ที่อ้างค่าหนึ่งโดยไม่พูดถึงอีกค่าคือการเลือกตัวเลขของตัวเอง '
        + 'แบบจำลองอนุภาครายชั่วโมงมีอยู่เพราะช่องว่างนี้ และห้ามเรียกมันว่าค่าการรั่วไหล '
        + 'เพราะมันจำลองว่าของที่ลอยไปไหน ไม่ใช่ว่ารั่วออกไปเท่าไหร่',
      zh: '比例可以借用，总量不可以。百分之七是一个海岸线长三千公里、湄南河贯穿其中的国家的全国平均值，而此处每一个数值都是全国层级，没有一个是海岛、府或区。锡昌岛的问题还反着跑——泰国环境研究院指出垃圾全年漂进来自河口，这是任何泄漏率都无法描述的。世界银行与同行评审研究之间四十倍的差距才是诚实的标题，只引用其中一个而不提另一个，就是在挑选自己想要的数字。每小时一次的粒子模拟正是因这道空缺而存在，绝不可改称为泄漏估算：它模拟漂浮物去向，而非泄漏了多少',
    },
    closes: {
      en: 'Not from the literature, at island scale. The nearest local substitute is a calibrated '
        + 'drift run: predicted shoreline contacts ranked against weighed cleanup kilograms - a '
        + 'comparison no published study was found to have made.',
      th: 'ปิดด้วยงานวิจัยในระดับเกาะไม่ได้ ของแทนที่ใกล้ที่สุดคือแบบจำลองที่สอบเทียบแล้ว — '
        + 'อันดับชายฝั่งที่ทำนายไว้ เทียบกับกิโลกรัมที่ชั่งได้จากการเก็บจริง '
        + 'ซึ่งยังไม่พบงานตีพิมพ์ไหนที่ทำการเทียบแบบนี้',
      zh: '在海岛尺度上无法靠文献填补。最接近的本地替代是一次经过校准的漂移模拟——把预测的海岸线接触排序，对照实际收集并称重的公斤数，而这样的对照尚未发现任何已发表研究做过',
    },
  },
  {
    key: 'reward_scheme_capture_rate',
    label: {
      en: 'Container capture rate achieved by reward and deposit schemes',
      th: 'อัตราการเก็บกลับที่ระบบให้รางวัลและระบบมัดจำทำได้',
      zh: '奖励制度与押金制度实际达成的容器回收率',
    },
    unit: 'fraction of containers returned',
    kind: 'band',
    band: { low: 0.35, high: 0.98 },
    figures: [
      {
        value: 0.90,
        source: {
          org: 'Reloop, Global snapshot of deposit return system performance',
          year: 2025,
          url: 'https://www.reloopplatform.org/wp-content/uploads/2025/11/20251124_Regional-snapshot-of-DRS-performance_Mini-FactSheet_vFinal.pdf',
          measuredOn: 'European median; Canada about 77%, the United States about 69%, Australia about 68%',
          readInFull: false,
        },
        note: {
          en: 'A median across mandated national systems, which is the top of what any incentive achieves.',
          th: 'ค่ากลางของระบบระดับชาติที่กฎหมายบังคับ ซึ่งเป็นเพดานของแรงจูงใจทุกแบบ',
          zh: '法律强制的国家级制度的中位数，也是任何激励手段的上限',
        },
      },
      {
        value: 0.92,
        source: {
          org: 'Reloop, Deposit return systems: key factors impacting performance',
          year: 2025,
          url: 'https://www.reloopplatform.org/wp-content/uploads/2025/11/20251124_Key-factors-impacting-DRS-performance_FactSheet_vFinal.pdf',
          measuredOn: 'Lithuania, from under 34% before its scheme to about 92% within two years',
          readInFull: false,
        },
        note: {
          en: 'The most useful figure here, because it shows the size of the jump a scheme causes.',
          th: 'ค่าที่มีประโยชน์ที่สุดในนี้ เพราะบอกขนาดของการกระโดดที่ระบบทำให้เกิด',
          zh: '此处最有用的数值，因为它显示了一项制度所带来的跃升幅度',
        },
      },
      {
        value: 0.35,
        source: {
          org: 'Reloop, Global Deposit Book',
          year: 2024,
          url: 'https://www.reloopplatform.org/wp-content/uploads/2024/12/Reloop-Global-Deposit-Book-2024.pdf',
          measuredOn: 'Massachusetts, the lowest 2024 rate reported; Oregon highest at 87%',
          readInFull: false,
        },
        note: {
          en: 'The floor, and the reason the band is too wide to plan against. Deposit value tracks the rate.',
          th: 'พื้นของช่วง และเหตุผลที่ช่วงนี้กว้างเกินกว่าจะใช้วางแผน มูลค่ามัดจำสัมพันธ์กับอัตราที่ได้',
          zh: '区间的下界，也是此区间宽到无法用于规划的原因。押金金额与回收率相关',
        },
      },
    ],
    context: [
      {
        org: 'Sensoneo, Positive impact of deposit return schemes',
        year: 0,
        url: 'https://www.sensoneo.com/global-waste-index/positive-impact-deposit-return-schemes/',
        measuredOn: 'cross-country comparison; Germany reported between 96% and 98.5%',
        readInFull: false,
      },
    ],
    transfer: {
      en: 'The warning matters more than the number. NOT ONE SYSTEM IN THIS RECORD IS A REWARD APP. '
        + 'Every one is a legally mandated deposit the shopper already paid and gets back in cash, '
        + 'which is why deposit value tracks return rate. ChivarGo pays points and holds no deposit, '
        + 'so these rates are a ceiling we will not reach rather than a target we can plan against. '
        + 'The honest use is the shape of the Lithuanian jump, not the height of the German one.',
      th: 'คำเตือนสำคัญกว่าตัวเลข ไม่มีระบบไหนในแฟ้มนี้เป็นแอปให้แต้ม '
        + 'ทุกอันคือมัดจำที่กฎหมายบังคับ ซึ่งผู้ซื้อจ่ายไปแล้วและได้คืนเป็นเงินสด '
        + 'นั่นคือเหตุผลที่มูลค่ามัดจำสัมพันธ์กับอัตราการคืน ChivarGo จ่ายแต้มและไม่ถือเงินมัดจำ '
        + 'อัตราพวกนี้จึงเป็นเพดานที่เราไปไม่ถึง ไม่ใช่เป้าที่วางแผนได้ '
        + 'ใช้ได้อย่างซื่อสัตย์คือรูปของการกระโดดแบบลิทัวเนีย ไม่ใช่ความสูงแบบเยอรมนี',
      zh: '警告比数字更重要。本文件中没有一个制度是积分应用程序，每一个都是法律强制、消费者已先付并可退还现金的押金，这正是押金金额与回收率相关的原因。ChivarGo 发放积分且不持有押金，因此这些比率是我们到不了的天花板，而不是可以规划的目标。诚实的用法是立陶宛跃升的形状，而不是德国的高度',
    },
    closes: {
      en: 'Containers returned at an island drop-off point over containers sold by the shops that '
        + 'joined, for one month.',
      th: 'จำนวนภาชนะที่คืนที่จุดรับบนเกาะ หารด้วยจำนวนที่ร้านซึ่งเข้าร่วมขายไป ในหนึ่งเดือน',
      zh: '一个月内岛上回收点收到的容器数，除以参与商家售出的容器数',
    },
  },
  {
    key: 'travel_emission_per_passenger_km',
    label: {
      en: 'Greenhouse-gas emission per passenger-kilometre by mode',
      th: 'การปล่อยก๊าซเรือนกระจกต่อผู้โดยสาร-กิโลเมตร แยกตามพาหนะ',
      zh: '按交通方式划分的每旅客公里温室气体排放',
    },
    unit: 'kgCO2e/passenger-km',
    kind: 'band',
    band: { low: 0.01871, high: 0.12933 },
    figures: [
      {
        value: 0.01871,
        source: {
          org: 'UK Department for Environment, Food and Rural Affairs, greenhouse-gas conversion factors (reproduced by Greentryst)',
          year: 2025,
          url: 'https://www.greentryst.com/emission-factors/sea-travel-ferry-foot-passenger-scope-3-defra-2025',
          measuredOn: 'UK ferry fleet, foot passenger; unchanged in the 2026 table',
          readInFull: false,
        },
        note: {
          en: 'A foot passenger carries no vehicle, which is the closest thing in any published table to somebody walking onto a Koh Sichang ferry.',
          th: 'ผู้โดยสารเดินเท้าไม่ได้พาพาหนะขึ้นเรือ ซึ่งใกล้เคียงที่สุดในตารางที่เผยแพร่กับคนที่เดินขึ้นเรือเกาะสีชัง',
          zh: '步行旅客不带车辆上船，这是任何已发表表格中最接近步行登上锡昌岛渡船的情形',
        },
      },
      {
        value: 0.1127,
        source: {
          org: 'UK Department for Environment, Food and Rural Affairs, greenhouse-gas conversion factors (reproduced by Greentryst)',
          year: 2025,
          url: 'https://www.greentryst.com/emission-factors/sea-travel-ferry-average-passenger-scope-3-defra-2025',
          measuredOn: 'UK ferry fleet, average passenger; blends foot and vehicle passengers',
          readInFull: false,
        },
        note: {
          en: 'Six times the foot-passenger figure, because the vehicle deck is in the average. The width of this band is a question of what is aboard, not of measurement error.',
          th: 'สูงกว่าค่าผู้โดยสารเดินเท้าหกเท่า เพราะมีดาดฟ้ารถรวมอยู่ในค่าเฉลี่ย ความกว้างของช่วงนี้คือคำถามว่าอะไรอยู่บนเรือ ไม่ใช่ความคลาดเคลื่อนของการวัด',
          zh: '为步行旅客数值的六倍，因为平均值里含有车辆甲板。此区间的宽度是船上载了什么的问题，不是测量误差',
        },
      },
      {
        value: 0.12933,
        source: {
          org: 'UK Department for Environment, Food and Rural Affairs, greenhouse-gas conversion factors (reproduced by Greentryst / Greencalculus)',
          year: 2026,
          url: 'https://greencalculus.com/data/defra-emission-factors/',
          measuredOn: 'UK ferry fleet, car passenger; the driver carries this and each extra passenger 0.0187, divided by the total aboard',
          readInFull: false,
        },
        note: {
          en: 'The ceiling, and irrelevant here: no car boards a Koh Sichang passenger boat.',
          th: 'ค่าสูงสุด และไม่เกี่ยวกับเราเลย เพราะไม่มีรถขึ้นเรือโดยสารเกาะสีชัง',
          zh: '上限，且与我们完全无关：锡昌岛的客船上不载汽车',
        },
      },
    ],
    context: [
      {
        org: 'Thailand Greenhouse Gas Management Organization, emission factor table (Thai Carbon Label)',
        year: 0,
        url: 'https://thaicarbonlabel.tgo.or.th/admin/uploadfiles/emission/ts_578cd2cb78.pdf',
        measuredOn: 'factors per litre of fuel, for organisational carbon footprints',
        readInFull: false,
      },
      {
        org: 'Thailand Greenhouse Gas Management Organization, T-VER methodology tool',
        year: 0,
        url: 'https://tver.tgo.or.th/database/Uploads/Tool/b969c74b-616c-475e-a6b3-fdfda6032264.pdf',
        measuredOn: 'freight defaults in gCO2 per tonne-kilometre: about 245 light truck, 129 heavy truck',
        readInFull: false,
      },
    ],
    transfer: {
      en: 'A per-passenger-kilometre factor exists, and it is British. The United Kingdom publishes '
        + 'one for a fleet of roll-on roll-off ships crossing the Channel; Koh Sichang is served by '
        + 'wooden passenger boats on a twelve-kilometre run, and the two share a unit and nothing '
        + 'else. Thailand has the authoritative factors and they are in the wrong unit for us. Per litre of '
        + 'fuel needs a consumption rate; per tonne-kilometre is freight, not passengers. Turning '
        + 'either into per-passenger-kilometre needs an occupancy assumption, and a Koh Sichang ferry '
        + 'with eleven people aboard is not the same vehicle as the same ferry with ninety. This is '
        + 'the whole reason `low-carbon.ts` pays Trip Points instead of Green Points and `esg.ts` '
        + 'prints no carbon figure: the refusal was right, and now it has a citation.',
      th: 'ค่าต่อผู้โดยสาร-กิโลเมตรมีอยู่ และเป็นของอังกฤษ สหราชอาณาจักรเผยแพร่ค่าของเรือเฟอร์รี่ขนรถข้ามช่องแคบ '
        + 'ส่วนเกาะสีชังใช้เรือไม้โดยสารวิ่งสิบสองกิโลเมตร สองอย่างนี้มีหน่วยเหมือนกัน และไม่มีอะไรเหมือนกันอีกเลย '
        + 'ไทยมีค่าที่เป็นทางการ แต่อยู่ในหน่วยที่เราใช้ไม่ได้ ค่าต่อลิตรต้องมีอัตราสิ้นเปลือง '
        + 'ค่าต่อตัน-กม. เป็นการขนส่งสินค้า ไม่ใช่ผู้โดยสาร การแปลงเป็นต่อคน-กม. ต้องสมมติจำนวนผู้โดยสาร '
        + 'และเรือสีชังที่มีคนสิบเอ็ดคน ไม่ใช่พาหนะเดียวกับเรือลำเดิมที่มีเก้าสิบคน '
        + 'นี่คือเหตุผลทั้งหมดที่ low-carbon.ts จ่าย Trip Points ไม่ใช่ Green Points และ esg.ts ไม่พิมพ์ตัวเลขคาร์บอน '
        + 'การปฏิเสธนั้นถูกต้อง และตอนนี้มีที่มาอ้างอิงแล้ว',
      zh: '每旅客公里的系数确实存在，而且是英国的。英国公布的是横渡海峡的滚装船队数值；锡昌岛跑的是十二公里的木质客船，两者只共用一个单位，别无共同之处。泰国有权威系数，但单位对我们不适用。每升燃油需要油耗率，每吨公里是货运而非客运，换算成每旅客公里需要假设载客人数，而船上十一个人的锡昌岛渡船，与同一条船上九十个人时并非同一部交通工具。这正是 low-carbon.ts 发放 Trip Points 而非 Green Points、esg.ts 不打印碳数字的全部原因：那个拒绝是对的，现在它有了出处',
    },
    closes: {
      en: 'A published passenger-kilometre factor for a Thai coastal ferry, or a fuel log and a '
        + 'passenger count from one operator for the same voyages.',
      th: 'ค่าต่อผู้โดยสาร-กิโลเมตรของเรือโดยสารชายฝั่งไทยที่เผยแพร่แล้ว '
        + 'หรือบันทึกน้ำมันกับจำนวนผู้โดยสารของผู้ประกอบการรายหนึ่งในเที่ยวเดียวกัน',
      zh: '已公布的泰国沿海客船每旅客公里系数，或某一营运商同一批航次的油耗记录与载客人数',
    },
  },
  {
    key: 'cleanup_kg_per_volunteer',
    label: {
      en: 'Rubbish collected per volunteer, per cleanup',
      th: 'ขยะที่เก็บได้ต่ออาสาสมัครหนึ่งคน ต่อการเก็บหนึ่งครั้ง',
      zh: '每位志愿者每次清理所收集的垃圾量',
    },
    unit: 'kg/volunteer',
    kind: 'band',
    band: { low: 6.9, high: 7.5 },
    figures: [
      {
        value: 6.96,
        source: {
          org: 'Ocean Conservancy, International Coastal Cleanup annual report',
          year: 2024,
          url: 'https://oceanconservancy.org/wp-content/uploads/2025/09/FINAL_ICCAnnualReport_Digital.pdf',
          measuredOn: '486,706 volunteers and 7,467,721 pounds worldwide in 2024; the per-volunteer figure is this file dividing one by the other, not a published number',
          readInFull: false,
        },
        note: {
          en: 'THE DIVISION IS OURS. Ocean Conservancy publishes the two totals and not the ratio, so this is an arithmetic result and has to be labelled as one.',
          th: 'การหารเป็นของเราเอง Ocean Conservancy เผยแพร่สองยอดรวม ไม่ได้เผยแพร่อัตราส่วน นี่จึงเป็นผลการคำนวณ และต้องติดป้ายว่าเป็นเช่นนั้น',
          zh: '这个除法是我们自己做的。Ocean Conservancy 公布两个总数，并未公布比值，因此这是一个计算结果，必须如此标注',
        },
      },
    ],
    context: [
      {
        org: 'Upcycling the Oceans, Thailand (PTT Global Chemical, Tourism Authority of Thailand, Ecoalf Foundation)',
        year: 0,
        url: 'https://sustainability.pttgcgroup.com/en/newsroom/featured-stories/152/from-koh-samet-to-phuket-the-upcycling-the-oceans-thailand-project-is-tackling-the-growing-problem-of-plastic-waste-and-working-to-preserve-the-natural-beauty-of-the-seas-around-thailand',
        measuredOn: 'Thai islands from 2017 - Ko Samet, Ko Tao and Phuket - more than 40 tonnes of PET collected cumulatively, with no volunteer count published',
        readInFull: false,
      },
    ],
    transfer: {
      en: 'This is the most directly usable prior in the file, because it is the only one measured on '
        + 'the same act the app records: a person on a beach, filling a bag. It is also the one most '
        + 'likely to be wrong at any single cleanup - seven kilos is a world average over a day, and '
        + 'a quest runs for an hour. Use it to catch a weight that cannot be true, not to predict one. '
        + "A SEVENTY-KILO BAG FROM ONE PERSON IS A SCALE ERROR OR A LORRY, and before this file "
        + 'nothing in the system could say so.',
      th: 'นี่คือ prior ที่ใช้ได้ตรงที่สุดในแฟ้มนี้ เพราะเป็นค่าเดียวที่วัดจากการกระทำเดียวกับที่แอปบันทึก — '
        + 'คนหนึ่งคนบนหาด กำลังใส่ถุง และเป็นค่าที่มีโอกาสผิดมากที่สุดในการเก็บครั้งใดครั้งหนึ่ง '
        + 'เจ็ดกิโลคือค่าเฉลี่ยทั้งโลกตลอดวัน ส่วนเควสใช้เวลาชั่วโมงเดียว '
        + 'ใช้มันจับน้ำหนักที่เป็นไปไม่ได้ ไม่ใช่ใช้ทำนายน้ำหนัก '
        + 'ถุงเจ็ดสิบกิโลจากคนเดียวคือตาชั่งผิดหรือรถบรรทุก และก่อนมีแฟ้มนี้ ไม่มีอะไรในระบบที่พูดได้',
      zh: '这是本文件中最能直接使用的 prior，因为它是唯一一个针对应用程序所记录的同一行为测得的——一个人在海滩上装袋。它同时也是任何单次清理中最可能出错的一个：七公斤是全世界一整天的平均值，而一个任务只持续一小时。用它来识别不可能成立的重量，而不是用来预测重量。一个人交出七十公斤的袋子，意味着秤坏了或来了一辆卡车，而在本文件之前，系统里没有任何东西能说出这一点',
    },
    closes: {
      en: 'It is already close. Ten weighed quests on the island with a head count beside each gives '
        + 'a local figure that beats a world average outright.',
      th: 'ใกล้ปิดอยู่แล้ว เควสที่ชั่งน้ำหนักสิบครั้งบนเกาะ พร้อมจำนวนคนข้างแต่ละครั้ง '
        + 'ให้ค่าท้องถิ่นที่ดีกว่าค่าเฉลี่ยโลกทันที',
      zh: '已经很接近了。岛上十次经过称重的任务，每次旁边记下人数，就能得到一个直接胜过全球平均值的本地数值',
    },
  },
  {
    key: 'island_waste_diversion_rate',
    label: {
      en: 'Share of island waste diverted from disposal',
      th: 'สัดส่วนขยะบนเกาะที่เบี่ยงออกจากการกำจัด',
      zh: '海岛垃圾中被转移出最终处置的比例',
    },
    unit: 'fraction by weight',
    kind: 'band',
    band: { low: 0.2038, high: 0.53 },
    figures: [
      {
        value: 0.53,
        source: {
          org: 'Three Philippine Islands Show What Real Zero Waste Looks Like (Boracay Island News)',
          year: 2021,
          url: 'https://www.boracayislandnews.com/three-philippine-islands-show-what-real-zero-waste-looks-like/',
          measuredOn: 'Apo Island, Philippines, after decentralised collection and four materials recovery facilities; no pre-programme baseline given',
          readInFull: false,
        },
        note: {
          en: 'The ceiling found anywhere for a small island, and reported without the baseline that would make it a result.',
          th: 'ค่าสูงสุดที่พบของเกาะเล็ก และรายงานโดยไม่มีค่าฐาน ซึ่งเป็นสิ่งที่จะทำให้มันเป็นผลลัพธ์',
          zh: '在任何地方找到的小型海岛最高值，且在报告时没有基线——而基线才是让它成为一项成果的东西',
        },
      },
      {
        value: 0.2038,
        source: {
          org: 'Municipal Solid Waste Characteristics: Recycling Potential and Waste Diversion Rate in Bali Province, Indonesia',
          year: 0,
          url: 'https://www.researchgate.net/publication/351507996_Municipal_Solid_Waste_Characteristics_Recycling_Potential_and_Waste_Diversion_Rate_in_Bali_Province_Indonesia',
          measuredOn: 'Bali province; 20.38% by weight actually diverted against a 65.56% technical potential',
          readInFull: false,
        },
        note: {
          en: 'The most honest figure here, because it reports the gap between what was possible and what happened - a third of it.',
          th: 'ค่าที่ซื่อสัตย์ที่สุดในนี้ เพราะรายงานช่องว่างระหว่างสิ่งที่ทำได้กับสิ่งที่เกิดขึ้นจริง — หนึ่งในสาม',
          zh: '此处最诚实的数值，因为它报告了可能做到与实际发生之间的差距——三分之一',
        },
      },
    ],
    context: [
      {
        org: 'Three Philippine Islands Show What Real Zero Waste Looks Like (Boracay Island News)',
        year: 2022,
        url: 'https://www.boracayislandnews.com/three-philippine-islands-show-what-real-zero-waste-looks-like/',
        measuredOn: 'Isla Verde, Philippines; diversion rose from 852 kg/day in 2019 to 13,763 kg/day by 2022, a sixteenfold rise under a zero-waste programme',
        readInFull: false,
      },
      {
        org: '12 เกาะ 12 แนวทางปฏิบัติในการจัดการขยะ (Thailand Environment Institute)',
        year: 0,
        url: 'https://www.tei.or.th/file/library/12Islands-Waste-Management_86.pdf',
        measuredOn: 'twelve Thai islands and their waste-management practice; the nearest thing to a Thai island baseline found anywhere',
        readInFull: false,
      },
    ],
    transfer: {
      en: 'Every figure here comes from an island that sorts its own waste with its own facilities, '
        + 'and ChivarGo builds none. What transfers is the SHAPE of Isla Verde - a sixteenfold rise '
        + 'in three years - as evidence that the ceiling on a small island is set by organisation '
        + 'rather than by technology. What does not transfer is the level: Koh Sichang has four '
        + 'incinerators of which two run, and no published diversion rate at all. Quoting 53% beside '
        + "our name would be borrowing Apo Island's result.",
      th: 'ทุกค่าในนี้มาจากเกาะที่คัดแยกขยะเองด้วยโรงงานของตัวเอง ซึ่ง ChivarGo ไม่ได้สร้างเลย '
        + 'สิ่งที่โอนมาได้คือ "รูป" ของเกาะอิสลาเบร์เด — โตสิบหกเท่าในสามปี — '
        + 'เป็นหลักฐานว่าเพดานของเกาะเล็กถูกกำหนดด้วยการจัดการ ไม่ใช่เทคโนโลยี '
        + 'สิ่งที่โอนมาไม่ได้คือระดับ เกาะสีชังมีเตาเผาสี่เตาที่เดินได้สองเตา และไม่มีอัตราการเบี่ยงที่เผยแพร่เลย '
        + 'การอ้าง 53% ข้างชื่อเรา คือการหยิบผลงานของเกาะอาโปมาใช้',
      zh: '此处每一个数值都来自用自有设施分类自家垃圾的海岛，而 ChivarGo 一个设施也不建。可以借用的是绿岛（Isla Verde）的形状——三年内增长十六倍——它证明小型海岛的上限由组织方式决定，而不是由技术决定。不能借用的是水平：锡昌岛有四台焚化炉、两台能运转，而且完全没有已公布的转移率。把 53% 摆在我们名字旁边，就是在借用阿波岛的成果',
    },
    closes: {
      en: 'The municipality\'s own tonnage in and tonnage burned, for one month, beside what the '
        + 'drop-off points received in the same month.',
      th: 'ปริมาณขยะเข้าและปริมาณที่เผาได้ของเทศบาลเอง หนึ่งเดือน '
        + 'วางข้างปริมาณที่จุดรับของบนเกาะรับไว้ในเดือนเดียวกัน',
      zh: '市镇自身一个月的进场垃圾量与焚烧量，与同一个月岛上回收点收到的量并列',
    },
  },
];

export const priorByKey = (key: PriorKey): WorldPrior =>
  PRIORS.find((p) => p.key === key)!;

/** Priors with nothing usable behind them. The honest headline of this file. */
export const absentPriors = (): readonly WorldPrior[] =>
  PRIORS.filter((p) => p.kind === 'absent');

/** Priors whose sources contradict one another, so no single figure may be shown. */
export const disputedPriors = (): readonly WorldPrior[] =>
  PRIORS.filter((p) => p.kind === 'disputed');

/**
 * Every source behind this file that nobody on the team has opened yet.
 *
 * This is deliberately a function and not a comment. A reading list in a
 * comment goes stale the moment somebody does the reading; this one empties
 * itself as `readInFull` flips, and until then it is the shortest honest answer
 * to "where did these numbers come from".
 */
export const unreadSources = (): readonly PriorSource[] =>
  PRIORS.flatMap((p) => [...p.figures.map((f) => f.source), ...p.context])
    .filter((s) => !s.readInFull);

/**
 * The line this file may never cross, in the words a screen has to carry.
 *
 * Shaped after `attributionNote` in `coastal-calibration.ts` for the same
 * reason: a caption that lives beside the data cannot be forgotten by the page
 * that renders it, and a caption in a design document can.
 */
export const priorNote = {
  en: 'These figures were measured somewhere else, by somebody else. They describe a population, '
    + 'never a person, and they can never award a point or verify a submission. Only a named host '
    + 'confirming one piece of evidence does that.',
  th: 'ตัวเลขเหล่านี้วัดมาจากที่อื่น โดยคนอื่น มันอธิบายประชากร ไม่ใช่บุคคล '
    + 'และให้แต้มหรือยืนยันหลักฐานไม่ได้เลย มีเพียง host ที่มีชื่อซึ่งยืนยันหลักฐานหนึ่งชิ้นเท่านั้นที่ทำได้',
  zh: '这些数字是别人在别处测得的。它们描述的是群体，不是个人，既不能发放积分，也不能验证任何提交。只有具名的 host 确认某一件证据才能做到',
} as const;
