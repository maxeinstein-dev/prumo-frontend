import { CurrencyCode } from '../context/CurrencyContext';
import { Locale } from '../context/I18nContext';
import { appLocale } from './locale';

// Mapeamento de país para moeda (usa apenas moedas suportadas, USD como fallback)
export const COUNTRY_CURRENCY_MAP: Record<string, CurrencyCode> = {
  // Américas
  'BR': 'BRL', 'US': 'USD', 'CA': 'CAD', 'MX': 'MXN', 'AR': 'ARS', 'CL': 'CLP', 'CO': 'COP', 'UY': 'UYU',
  'PE': 'USD', 'BO': 'USD', 'PY': 'USD', 'VE': 'USD', 'EC': 'USD', 'GY': 'USD', 'SR': 'USD',
  'CR': 'USD', 'PA': 'USD', 'NI': 'USD', 'HN': 'USD', 'GT': 'USD', 'BZ': 'USD', 'SV': 'USD',
  'JM': 'USD', 'HT': 'USD', 'CU': 'USD', 'DO': 'USD', 'PR': 'USD', 'TT': 'USD', 'BB': 'USD',
  'BS': 'USD', 'AG': 'USD', 'DM': 'USD', 'GD': 'USD', 'KN': 'USD', 'LC': 'USD', 'VC': 'USD',
  
  // Europa
  'GB': 'GBP', 'CH': 'CHF', 'DE': 'EUR', 'FR': 'EUR', 'ES': 'EUR', 'IT': 'EUR', 'SE': 'SEK',
  'NO': 'NOK', 'DK': 'DKK', 'PL': 'PLN', 'RU': 'RUB', 'TR': 'TRY', 'AT': 'EUR', 'BE': 'EUR',
  'FI': 'EUR', 'GR': 'EUR', 'IE': 'EUR', 'LU': 'EUR', 'NL': 'EUR', 'PT': 'EUR', 'IS': 'USD',
  'CZ': 'USD', 'HU': 'USD', 'RO': 'USD', 'BG': 'USD', 'HR': 'USD', 'RS': 'USD', 'BA': 'USD',
  'MK': 'USD', 'AL': 'USD', 'ME': 'EUR', 'XK': 'EUR', 'SI': 'EUR', 'SK': 'EUR', 'EE': 'EUR',
  'LV': 'EUR', 'LT': 'EUR', 'BY': 'USD', 'UA': 'USD', 'MD': 'USD', 'GE': 'USD', 'AM': 'USD',
  'AZ': 'USD', 'CY': 'EUR', 'MT': 'EUR', 'AD': 'EUR', 'LI': 'CHF', 'MC': 'EUR', 'SM': 'EUR', 'VA': 'EUR',
  
  // Ásia
  'CN': 'CNY', 'JP': 'JPY', 'IN': 'INR', 'ID': 'IDR', 'PK': 'PKR', 'KR': 'KRW', 'SG': 'SGD',
  'TH': 'THB', 'VN': 'VND', 'PH': 'PHP', 'MY': 'MYR', 'BD': 'USD', 'MM': 'USD', 'KH': 'USD',
  'LA': 'USD', 'BN': 'USD', 'TL': 'USD', 'MN': 'USD', 'KZ': 'USD', 'UZ': 'USD', 'TJ': 'USD',
  'TM': 'USD', 'KG': 'USD', 'AF': 'USD', 'IR': 'USD', 'IQ': 'USD', 'SA': 'USD', 'AE': 'USD',
  'OM': 'USD', 'YE': 'USD', 'KW': 'USD', 'QA': 'USD', 'BH': 'USD', 'JO': 'USD', 'LB': 'USD',
  'SY': 'USD', 'IL': 'USD', 'PS': 'USD', 'LK': 'USD', 'MV': 'USD', 'NP': 'USD', 'BT': 'USD',
  'TW': 'USD', 'HK': 'HKD', 'MO': 'USD', 'KP': 'USD',
  
  // África
  'ZA': 'ZAR', 'NG': 'USD', 'KE': 'USD', 'ET': 'USD', 'EG': 'USD', 'MA': 'USD', 'DZ': 'USD',
  'TN': 'USD', 'LY': 'USD', 'SD': 'USD', 'SS': 'USD', 'UG': 'USD', 'TZ': 'USD', 'RW': 'USD',
  'BI': 'USD', 'DJ': 'USD', 'ER': 'USD', 'SO': 'USD', 'GH': 'USD', 'SN': 'USD', 'ML': 'USD',
  'BF': 'USD', 'NE': 'USD', 'TD': 'USD', 'CM': 'USD', 'CF': 'USD', 'GA': 'USD', 'GQ': 'USD',
  'CG': 'USD', 'CD': 'USD', 'AO': 'USD', 'ZM': 'USD', 'MW': 'USD', 'MZ': 'USD', 'ZW': 'USD',
  'BW': 'USD', 'NA': 'USD', 'SZ': 'USD', 'LS': 'USD', 'MG': 'USD', 'MU': 'USD', 'SC': 'USD',
  'KM': 'USD', 'CV': 'USD', 'GW': 'USD', 'GN': 'USD', 'SL': 'USD', 'LR': 'USD', 'CI': 'USD',
  'TG': 'USD', 'BJ': 'USD', 'MR': 'USD', 'GM': 'USD', 'ST': 'USD',
  
  // Oceania
  'AU': 'AUD', 'NZ': 'NZD', 'PG': 'USD', 'FJ': 'USD', 'SB': 'USD', 'VU': 'USD', 'NC': 'USD',
  'PF': 'USD', 'WS': 'USD', 'TO': 'USD', 'TV': 'AUD', 'KI': 'AUD', 'NR': 'AUD', 'PW': 'USD',
  'FM': 'USD', 'MH': 'USD', 'AS': 'USD', 'GU': 'USD', 'MP': 'USD',
};

// Lista completa de todos os países do mundo (195 países reconhecidos pela ONU)
export const COUNTRIES = [
  // África (54 países)
  { code: 'ZA', name: 'África do Sul', currency: 'ZAR' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'AO', name: 'Angola', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'DZ', name: 'Argélia', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'BJ', name: 'Benin', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'BW', name: 'Botsuana', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'BF', name: 'Burquina Fasso', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'BI', name: 'Burundi', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'CV', name: 'Cabo Verde', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'CM', name: 'Camarões', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'TD', name: 'Chade', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'KM', name: 'Comores', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'CG', name: 'Congo', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'CD', name: 'República Democrática do Congo', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'CI', name: 'Costa do Marfim', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'DJ', name: 'Djibuti', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'EG', name: 'Egito', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'ER', name: 'Eritreia', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'SZ', name: 'Eswatini', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'ET', name: 'Etiópia', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'GA', name: 'Gabão', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'GM', name: 'Gâmbia', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'GH', name: 'Gana', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'GN', name: 'Guiné', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'GW', name: 'Guiné-Bissau', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'GQ', name: 'Guiné Equatorial', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'LS', name: 'Lesoto', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'LR', name: 'Libéria', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'LY', name: 'Líbia', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'MG', name: 'Madagáscar', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'MW', name: 'Maláui', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'ML', name: 'Mali', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'MA', name: 'Marrocos', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'MU', name: 'Maurícia', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'MR', name: 'Mauritânia', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'MZ', name: 'Moçambique', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'NA', name: 'Namíbia', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'NE', name: 'Níger', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'NG', name: 'Nigéria', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'KE', name: 'Quênia', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'CF', name: 'República Centro-Africana', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'RW', name: 'Ruanda', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'ST', name: 'São Tomé e Príncipe', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'SN', name: 'Senegal', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'SL', name: 'Serra Leoa', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'SC', name: 'Seychelles', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'SO', name: 'Somália', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'SD', name: 'Sudão', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'SS', name: 'Sudão do Sul', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'TZ', name: 'Tanzânia', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'TG', name: 'Togo', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'TN', name: 'Tunísia', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'UG', name: 'Uganda', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'ZM', name: 'Zâmbia', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'ZW', name: 'Zimbábue', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  
  // América (35 países)
  { code: 'AG', name: 'Antígua e Barbuda', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'AR', name: 'Argentina', currency: 'ARS' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'BS', name: 'Bahamas', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'BB', name: 'Barbados', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'BZ', name: 'Belize', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'BO', name: 'Bolívia', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'BR', name: 'Brasil', currency: 'BRL' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'CA', name: 'Canadá', currency: 'CAD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'CL', name: 'Chile', currency: 'CLP' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'CO', name: 'Colômbia', currency: 'COP' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'CR', name: 'Costa Rica', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'CU', name: 'Cuba', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'DM', name: 'Dominica', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'DO', name: 'República Dominicana', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'EC', name: 'Equador', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'SV', name: 'El Salvador', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'GD', name: 'Granada', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'GT', name: 'Guatemala', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'GY', name: 'Guiana', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'HT', name: 'Haiti', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'HN', name: 'Honduras', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'JM', name: 'Jamaica', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'MX', name: 'México', currency: 'MXN' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'NI', name: 'Nicarágua', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'PA', name: 'Panamá', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'PY', name: 'Paraguai', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'PE', name: 'Peru', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'KN', name: 'São Cristóvão e Neves', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'LC', name: 'Santa Lúcia', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'VC', name: 'São Vicente e Granadinas', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'SR', name: 'Suriname', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'TT', name: 'Trinidad e Tobago', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'US', name: 'Estados Unidos', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'UY', name: 'Uruguai', currency: 'UYU' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'VE', name: 'Venezuela', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  
  // Ásia (48 países)
  { code: 'AF', name: 'Afeganistão', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'SA', name: 'Arábia Saudita', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'AM', name: 'Armênia', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'AZ', name: 'Azerbaijão', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'BH', name: 'Bahrein', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'BD', name: 'Bangladesh', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'BN', name: 'Brunei', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'BT', name: 'Butão', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'KH', name: 'Camboja', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'KZ', name: 'Cazaquistão', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'CN', name: 'China', currency: 'CNY' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'CY', name: 'Chipre', currency: 'EUR' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'KP', name: 'Coreia do Norte', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'KR', name: 'Coreia do Sul', currency: 'KRW' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'AE', name: 'Emirados Árabes Unidos', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'PH', name: 'Filipinas', currency: 'PHP' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'GE', name: 'Geórgia', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'IN', name: 'Índia', currency: 'INR' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'ID', name: 'Indonésia', currency: 'IDR' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'IQ', name: 'Iraque', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'IR', name: 'Irã', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'IL', name: 'Israel', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'YE', name: 'Iêmen', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'JO', name: 'Jordânia', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'JP', name: 'Japão', currency: 'JPY' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'KW', name: 'Kuwait', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'LA', name: 'Laos', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'LB', name: 'Líbano', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'MY', name: 'Malásia', currency: 'MYR' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'MV', name: 'Maldivas', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'MM', name: 'Mianmar', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'MN', name: 'Mongólia', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'NP', name: 'Nepal', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'OM', name: 'Omã', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'PK', name: 'Paquistão', currency: 'PKR' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'QA', name: 'Qatar', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'KG', name: 'Quirguistão', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'RU', name: 'Rússia', currency: 'RUB' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'SG', name: 'Singapura', currency: 'SGD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'SY', name: 'Síria', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'LK', name: 'Sri Lanka', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'TJ', name: 'Tajiquistão', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'TH', name: 'Tailândia', currency: 'THB' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'TL', name: 'Timor-Leste', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'TM', name: 'Turcomenistão', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'TR', name: 'Turquia', currency: 'TRY' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'UZ', name: 'Uzbequistão', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'VN', name: 'Vietnã', currency: 'VND' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'PS', name: 'Palestina', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'TW', name: 'Taiwan', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'HK', name: 'Hong Kong', currency: 'HKD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'MO', name: 'Macau', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  
  // Europa (44 países)
  { code: 'AL', name: 'Albânia', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'DE', name: 'Alemanha', currency: 'EUR' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'AD', name: 'Andorra', currency: 'EUR' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'AT', name: 'Áustria', currency: 'EUR' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'BE', name: 'Bélgica', currency: 'EUR' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'BY', name: 'Bielorrússia', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'BA', name: 'Bósnia e Herzegovina', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'BG', name: 'Bulgária', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'HR', name: 'Croácia', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'DK', name: 'Dinamarca', currency: 'DKK' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'SK', name: 'Eslováquia', currency: 'EUR' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'SI', name: 'Eslovênia', currency: 'EUR' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'ES', name: 'Espanha', currency: 'EUR' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'EE', name: 'Estônia', currency: 'EUR' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'FI', name: 'Finlândia', currency: 'EUR' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'FR', name: 'França', currency: 'EUR' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'GR', name: 'Grécia', currency: 'EUR' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'HU', name: 'Hungria', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'IE', name: 'Irlanda', currency: 'EUR' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'IS', name: 'Islândia', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'IT', name: 'Itália', currency: 'EUR' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'LV', name: 'Letônia', currency: 'EUR' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'LI', name: 'Liechtenstein', currency: 'CHF' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'LT', name: 'Lituânia', currency: 'EUR' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'LU', name: 'Luxemburgo', currency: 'EUR' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'MT', name: 'Malta', currency: 'EUR' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'MD', name: 'Moldávia', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'MC', name: 'Mônaco', currency: 'EUR' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'ME', name: 'Montenegro', currency: 'EUR' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'NL', name: 'Países Baixos', currency: 'EUR' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'MK', name: 'Macedônia do Norte', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'NO', name: 'Noruega', currency: 'NOK' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'PL', name: 'Polônia', currency: 'PLN' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'PT', name: 'Portugal', currency: 'EUR' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'GB', name: 'Reino Unido', currency: 'GBP' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'RO', name: 'Romênia', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'SM', name: 'San Marino', currency: 'EUR' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'RS', name: 'Sérvia', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'SE', name: 'Suécia', currency: 'SEK' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'CH', name: 'Suíça', currency: 'CHF' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'UA', name: 'Ucrânia', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'VA', name: 'Vaticano', currency: 'EUR' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'XK', name: 'Kosovo', currency: 'EUR' }, // pt-data: reserva; tela usa Intl.DisplayNames
  
  // Oceania (14 países)
  { code: 'AU', name: 'Austrália', currency: 'AUD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'FJ', name: 'Fiji', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'KI', name: 'Kiribati', currency: 'AUD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'MH', name: 'Ilhas Marshall', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'FM', name: 'Micronésia', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'NR', name: 'Nauru', currency: 'AUD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'NZ', name: 'Nova Zelândia', currency: 'NZD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'PW', name: 'Palau', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'PG', name: 'Papua Nova Guiné', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'WS', name: 'Samoa', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'SB', name: 'Ilhas Salomão', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'TO', name: 'Tonga', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'TV', name: 'Tuvalu', currency: 'AUD' }, // pt-data: reserva; tela usa Intl.DisplayNames
  { code: 'VU', name: 'Vanuatu', currency: 'USD' }, // pt-data: reserva; tela usa Intl.DisplayNames
];

/**
 * The name of a country in the language in effect, from the browser (Intl.DisplayNames). Portuguese keeps the name of
 * the table above; any other language falls back to it when the browser does not know the code.
 */
export function countryName(code: string, fallback: string): string {
  const locale = appLocale();
  if (locale === 'pt-BR') return fallback;
  try {
    const name = new Intl.DisplayNames([locale], { type: 'region' }).of(code);
    if (name && name !== code) return name;
  } catch {
    // a browser without the data: the Portuguese name below
  }
  return fallback;
}

/** The options of the country select: the name in the language in effect, in that language's alphabetical order. */
export function countryOptions(): Array<{ value: string; label: string }> {
  const locale = appLocale();
  return COUNTRIES.map((country) => ({ value: country.code, label: countryName(country.code, country.name) }))
    .sort((a, b) => a.label.localeCompare(b.label, locale));
}

// Idiomas disponíveis
export const LANGUAGES: { code: Locale; name: string; nativeName: string }[] = [
  { code: 'pt-BR', name: 'Português (Brasil)', nativeName: 'Português' }, // pt-data: lista de idiomas sem uso na tela; o nome em português é só de referência
  { code: 'en-US', name: 'English (US)', nativeName: 'English' }, // pt-data: lista de idiomas sem uso na tela; o nome em português é só de referência
  { code: 'es-ES', name: 'Español (España)', nativeName: 'Español' }, // pt-data: lista de idiomas sem uso na tela; o nome em português é só de referência
  { code: 'ja-JP', name: '日本語 (Japonês)', nativeName: '日本語' }, // pt-data: lista de idiomas sem uso na tela; o nome em português é só de referência
  { code: 'ru-RU', name: 'Русский (Russo)', nativeName: 'Русский' }, // pt-data: lista de idiomas sem uso na tela; o nome em português é só de referência
  { code: 'zh-CN', name: '中文 (Mandarim)', nativeName: '中文' }, // pt-data: lista de idiomas sem uso na tela; o nome em português é só de referência
  { code: 'fr-FR', name: 'Français (Francês)', nativeName: 'Français' }, // pt-data: lista de idiomas sem uso na tela; o nome em português é só de referência
  { code: 'ar-SA', name: 'العربية (Árabe)', nativeName: 'العربية' }, // pt-data: lista de idiomas sem uso na tela; o nome em português é só de referência
];

