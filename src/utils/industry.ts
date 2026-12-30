/**
 * The industry of an asset said in full (Graham e Gordon 01): the segment of the B3 or the FII sector the server sends,
 * without the abbreviations of the source and in the language in effect. What the user typed is shown as typed. No React.
 */
import { investTx } from './investTexts';
import { appLocale } from './locale';

export interface Industry {
  name: string;
  /** USER = the sector the user chose; B3 or CVM = suggested by public data. */
  source: 'USER' | 'B3' | 'CVM';
}

/** name sent by the server -> [English, Portuguese when it is not the name itself]. */
const KNOWN: Record<string, readonly [string, string?]> = {
  'Logística': ['Logistics (warehouses)', 'Logística (galpões)'], // pt-data: nome de ramo que a API devolve
  'Recebíveis': ['Real estate receivables', 'Recebíveis imobiliários'], // pt-data: nome de ramo que a API devolve
  'Shoppings': ['Shopping malls'], // pt-data: nome de ramo que a API devolve
  'Lajes corporativas': ['Office buildings', 'Lajes corporativas (escritórios)'], // pt-data: nome de ramo que a API devolve
  'Híbrido': ['Mixed properties', 'Híbrido (vários tipos de imóvel)'], // pt-data: nome de ramo que a API devolve
  'Bens industriais': ['Industrial goods'], // pt-data: setor econômico da B3
  'Comunicações': ['Communications'], // pt-data: setor econômico da B3
  'Consumo cíclico': ['Cyclical consumption'], // pt-data: setor econômico da B3
  'Consumo não cíclico': ['Non-cyclical consumption'], // pt-data: setor econômico da B3
  'Financeiro': ['Financial'], // pt-data: setor econômico da B3
  'Materiais básicos': ['Basic materials'], // pt-data: setor econômico da B3
  'Petróleo, gás e biocombustíveis': ['Oil, gas and biofuels'], // pt-data: setor econômico da B3
  'Saúde': ['Health care'], // pt-data: setor econômico da B3
  'Tecnologia da informação': ['Information technology'], // pt-data: setor econômico da B3
  'Utilidade pública': ['Utilities'], // pt-data: setor econômico da B3
  'Acessórios': ['Accessories'], // pt-data: segmento da B3
  'Agricultura': ['Agriculture'], // pt-data: segmento da B3
  'Alimentos': ['Food'], // pt-data: segmento da B3
  'Alimentos Diversos': ['Assorted food', 'Alimentos diversos'], // pt-data: segmento da B3
  'Aluguel de carros': ['Car rental'], // pt-data: segmento da B3
  'Armas e Munições': ['Weapons and ammunition', 'Armas e munições'], // pt-data: segmento da B3
  'Artefatos de Cobre': ['Copper products', 'Artefatos de cobre'], // pt-data: segmento da B3
  'Artefatos de Ferro e Aço': ['Iron and steel products', 'Artefatos de ferro e aço'], // pt-data: segmento da B3
  'Atividades Esportivas': ['Sports', 'Atividades esportivas'], // pt-data: segmento da B3
  'Automóveis e Motocicletas': ['Cars and motorcycles', 'Automóveis e motocicletas'], // pt-data: segmento da B3
  'Açucar e Alcool': ['Sugar and ethanol', 'Açúcar e álcool'], // pt-data: segmento da B3
  'Bancos': ['Banks'], // pt-data: segmento da B3
  'Bicicletas': ['Bicycles'], // pt-data: segmento da B3
  'Brinquedos e Jogos': ['Toys and games', 'Brinquedos e jogos'], // pt-data: segmento da B3
  'Calçados': ['Footwear'], // pt-data: segmento da B3
  'Carnes e Derivados': ['Meat', 'Carnes e derivados'], // pt-data: segmento da B3
  'Cervejas e Refrigerantes': ['Beer and soft drinks', 'Cervejas e refrigerantes'], // pt-data: segmento da B3
  'Computadores e Equipamentos': ['Computers and equipment', 'Computadores e equipamentos'], // pt-data: segmento da B3
  'Construção Pesada': ['Heavy construction', 'Construção pesada'], // pt-data: segmento da B3
  'Corretoras de Seguros e Resseguros': ['Insurance brokers', 'Corretoras de seguros e resseguros'], // pt-data: segmento da B3
  'Distribuição de Combustíveis': ['Fuel distribution', 'Distribuição de combustíveis'], // pt-data: segmento da B3
  'Eletrodomésticos': ['Home appliances'], // pt-data: segmento da B3
  'Embalagens': ['Packaging'], // pt-data: segmento da B3
  'Energia Elétrica': ['Electric power', 'Energia elétrica'], // pt-data: segmento da B3
  'Engenharia Consultiva': ['Engineering consulting', 'Engenharia consultiva'], // pt-data: segmento da B3
  'Equipamentos': ['Equipment'], // pt-data: segmento da B3
  'Equipamentos e Serviços': ['Equipment and services', 'Equipamentos e serviços'], // pt-data: segmento da B3
  'Exploração de Imóveis': ['Property rental', 'Exploração de imóveis'], // pt-data: segmento da B3
  'Exploração de Rodovias': ['Toll roads', 'Exploração de rodovias'], // pt-data: segmento da B3
  'Exploração, Refino e Distribuição': ['Oil production, refining and distribution', 'Petróleo: exploração, refino e distribuição'], // pt-data: segmento da B3
  'Fertilizantes e Defensivos': ['Fertilizers and pesticides', 'Fertilizantes e defensivos'], // pt-data: segmento da B3
  'Fios e Tecidos': ['Yarns and fabrics', 'Fios e tecidos'], // pt-data: segmento da B3
  'Gestão de Recursos e Investimentos': ['Asset management', 'Gestão de recursos e investimentos'], // pt-data: segmento da B3
  'Gás': ['Gas'], // pt-data: segmento da B3
  'Holdings Diversificadas': ['Diversified holdings', 'Holdings diversificadas'], // pt-data: segmento da B3
  'Hotelaria': ['Hotels'], // pt-data: segmento da B3
  'Incorporações': ['Home building', 'Incorporação de imóveis'], // pt-data: segmento da B3
  'Intermediação Imobiliária': ['Real estate brokerage', 'Intermediação imobiliária'], // pt-data: segmento da B3
  'Linhas Aéreas de Passageiros': ['Passenger airlines', 'Linhas aéreas de passageiros'], // pt-data: segmento da B3
  'Madeira': ['Wood'], // pt-data: segmento da B3
  'Materiais Diversos': ['Assorted materials', 'Materiais diversos'], // pt-data: segmento da B3
  'Material Aeronáutico e de Defesa': ['Aircraft and defense', 'Material aeronáutico e de defesa'], // pt-data: segmento da B3
  'Material Rodoviário': ['Road vehicles', 'Material rodoviário'], // pt-data: segmento da B3
  'Material de Transporte': ['Transport equipment', 'Material de transporte'], // pt-data: segmento da B3
  'Medicamentos e Outros Produtos': ['Medicines and other products', 'Medicamentos e outros produtos'], // pt-data: segmento da B3
  'Minerais Metálicos': ['Mining', 'Mineração (minerais metálicos)'], // pt-data: segmento da B3
  'Motores, Compressores e Outros': ['Engines, compressors and others', 'Motores, compressores e outros'], // pt-data: segmento da B3
  'Máq. e Equip. Construção e Agrícolas': ['Construction and farm machinery', 'Máquinas de construção e agrícolas'], // pt-data: segmento da B3
  'Máq. e Equip. Industriais': ['Industrial machinery', 'Máquinas e equipamentos industriais'], // pt-data: segmento da B3
  'Móveis': ['Furniture'], // pt-data: segmento da B3
  'Outros': ['Others'], // pt-data: segmento da B3
  'Outros Intermediarios Financeiros': ['Other financial intermediaries', 'Outros intermediários financeiros'], // pt-data: segmento da B3
  'Outros Títulos': ['Other securities', 'Outros títulos'], // pt-data: segmento da B3
  'Papel e Celulose': ['Pulp and paper', 'Papel e celulose'], // pt-data: segmento da B3
  'Petroquímicos': ['Petrochemicals'], // pt-data: segmento da B3
  'Produtos Diversos': ['Assorted products', 'Produtos diversos'], // pt-data: segmento da B3
  'Produtos de Cuidado Pessoal': ['Personal care', 'Produtos de cuidado pessoal'], // pt-data: segmento da B3
  'Produtos de Limpeza': ['Cleaning products', 'Produtos de limpeza'], // pt-data: segmento da B3
  'Produtos para Construção': ['Construction products', 'Produtos para construção'], // pt-data: segmento da B3
  'Produção de Eventos e Shows': ['Events and shows', 'Produção de eventos e shows'], // pt-data: segmento da B3
  'Programas de Fidelização': ['Loyalty programs', 'Programas de fidelização'], // pt-data: segmento da B3
  'Programas e Serviços': ['Software and services', 'Programas e serviços de computador'], // pt-data: segmento da B3
  'Químicos Diversos': ['Assorted chemicals', 'Químicos diversos'], // pt-data: segmento da B3
  'Resseguradoras': ['Reinsurers'], // pt-data: segmento da B3
  'Restaurante e Similares': ['Restaurants', 'Restaurante e similares'], // pt-data: segmento da B3
  'Securitizadoras de Recebíveis': ['Receivables securitization', 'Securitizadoras de recebíveis'], // pt-data: segmento da B3
  'Seguradoras': ['Insurers'], // pt-data: segmento da B3
  'Serv.Méd.Hospit.,Análises e Diagnósticos': ['Hospitals, medical services and diagnostics', 'Serviços médicos, hospitais e diagnósticos'], // pt-data: segmento da B3
  'Serviços Diversos': ['Assorted services', 'Serviços diversos'], // pt-data: segmento da B3
  'Serviços Educacionais': ['Education', 'Serviços educacionais'], // pt-data: segmento da B3
  'Serviços Financeiros Diversos': ['Assorted financial services', 'Serviços financeiros diversos'], // pt-data: segmento da B3
  'Serviços de Apoio e Armazenagem': ['Support services and storage', 'Serviços de apoio e armazenagem'], // pt-data: segmento da B3
  'Siderurgia': ['Steel'], // pt-data: segmento da B3
  'Tecidos, Vestuário e Calçados': ['Fabrics, clothing and footwear', 'Tecidos, vestuário e calçados'], // pt-data: segmento da B3
  'Telecomunicações': ['Telecommunications'], // pt-data: segmento da B3
  'Transporte Ferroviário': ['Rail transport', 'Transporte ferroviário'], // pt-data: segmento da B3
  'Transporte Hidroviário': ['Water transport', 'Transporte hidroviário'], // pt-data: segmento da B3
  'Transporte Rodoviário': ['Road transport', 'Transporte rodoviário'], // pt-data: segmento da B3
  'Utensílios Domésticos': ['Household items', 'Utensílios domésticos'], // pt-data: segmento da B3
  'Vestuário': ['Clothing'], // pt-data: segmento da B3
  'Viagens e Turismo': ['Travel and tourism', 'Viagens e turismo'], // pt-data: segmento da B3
  'Água e Saneamento': ['Water and sanitation', 'Água e saneamento'], // pt-data: segmento da B3
};

export function industryText(name: string): string {
  const known = Object.prototype.hasOwnProperty.call(KNOWN, name) ? KNOWN[name] : undefined;
  if (!known) return name;
  return appLocale() === 'en-US' ? known[0] : (known[1] ?? name);
}

/**
 * What goes next to the ticker. "Ramo não informado" only for the classes that have an industry; null when there is
 * nothing to say (another class, or a server that does not send it yet).
 */
export function industryLabel(x: { industry?: Industry | null }, assetClass: string | null | undefined): string | null {
  if (x.industry === undefined || (assetClass !== 'STOCK' && assetClass !== 'REAL_ESTATE_FUND')) return null;
  return x.industry ? industryText(x.industry.name) : investTx('invNoIndustry');
}
