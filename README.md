# Ordo

**Toptan satış ve üretim ekipleri için web tabanlı satış CRM’i.**

Ordo, şirketlere, kişilere, satış fırsatlarına ve görüşme geçmişine ortak bir çalışma alanından erişim sağlar. Satış ekibi hangi fırsatların ilerlediğini, ne kadar gelir beklendiğini ve sırada hangi takibin olduğunu görebilir.

[Hızlı başlangıç](#hızlı-başlangıç) · [Mimari](#mimari) · [Dağıtım](#dağıtım) · [Doğrulama](#doğrulama)

## Ordo ile neler yapılır?

| Bölüm | Ne işe yarar? |
| --- | --- |
| **Panel** | Aylık kazanılan geliri, beklenen geliri, satış hunisini, son etkinlikleri ve yaklaşan ya da geciken takipleri gösterir. |
| **Satış hattı** | Fırsatları aşamalarına göre kartlar halinde gösterir. Kartlar fareyle veya klavyeyle taşınabilir ve sıraları kaydedilir. |
| **Fırsatlar** | Tutarı, kapanış olasılığını, kapanış tarihini ve sonraki adımı gösterir. Tekrarlanan siparişler için mevcut fırsattan yeni bir fırsat açılabilir. |
| **Kişiler** | Adayları ve müşterileri durumlarına göre filtrelemeyi, iletişim bilgilerini ve etkinlik geçmişini görmeyi sağlar. |
| **Kuruluşlar** | Her şirketin bilgilerini, kişilerini ve fırsatlarını bir arada gösterir. |

Üst çubuktaki arama kuruluşları, kişileri ve fırsatları bulur. Kişi ve fırsat sayfalarındaki zaman çizelgesine not, arama ve e-posta kaydı eklenebilir, takip tarihi konabilir. Arayüz Türkçe ve İngilizcedir. Açık, koyu ve sistem temalarını destekler.

## Satış akışı

Yeni bir fırsat bir kuruluşa bağlanır. Ekip, fırsatı satış hattı boyunca ilerletir ve sonucu kazanç veya kayıp olarak kaydeder. Diyagram tipik ilerleyişi ve aşamaların varsayılan kapanış olasılıklarını gösterir.

```mermaid
flowchart LR
    accTitle: Ordo satış akışı
    accDescr: Yeni bir fırsat nitelikli, teklif ve pazarlık aşamalarından geçerek kazanıldı veya kaybedildi olarak kapanabilir.

    New("Yeni · %10") --> Qualified("Nitelikli · %30")
    Qualified --> Proposal("Teklif · %60")
    Proposal --> Negotiation("Pazarlık · %80")
    Negotiation --> Won("Kazanıldı · %100")
    Negotiation --> Lost("Kaybedildi · %0")

    classDef openStage fill:#E8F1FB,stroke:#527399,color:#163655
    classDef wonStage fill:#E0F4EB,stroke:#40826B,color:#154D3B
    classDef lostStage fill:#FAEBE7,stroke:#A45D51,color:#6B3025
    class New,Qualified,Proposal,Negotiation openStage
    class Won wonStage
    class Lost lostStage
```

Ordo her aşama değişikliğini fırsatın zaman çizelgesine otomatik olarak ekler. Beklenen gelir, açık fırsatların tutarları kapanış olasılıklarıyla çarpıldıktan sonra toplanarak hesaplanır. Tutarlar ABD doları cinsindendir.

## Hızlı başlangıç

Depo kökünde çalışın. **Node.js 24 veya üzeri** ve **uv** kurulu olmalıdır. İlk çalıştırma bağımlılıkları indirir ve Python 3.13 ortamını uv ile hazırlar.

```sh
npm run dev:local
```

Uygulama [127.0.0.1:5173](http://127.0.0.1:5173) adresinde, API ise 8000 numaralı portta çalışır. İlk başlangıçta örnek veriler `data/ordo-local.db` dosyasına yüklenir. Yerel mod Supabase’e bağlanmadan, bağımlılıklar kurulduktan sonra çevrimdışı çalışır.

PowerShell `npm.ps1` çalıştırmayı engellerse `npm.cmd run dev:local` kullanın.

| Yerel hesap | Parola |
| --- | --- |
| `ayse@ordo.local` | `ordo-local` |
| `sam@ordo.local` | `ordo-local` |

### Paylaşılan ekip verisiyle geliştirme

Ekip modunda kullanıcılar e-posta ve parolayla Supabase Auth üzerinden giriş yapar ve aynı PostgreSQL veritabanını kullanır. Supabase projesinde herkese açık kayıt kapatılır, asimetrik imzalama anahtarı kullanılır ve ekip hesapları Supabase panelinden oluşturulur.

Aşağıdaki ayarları depo kökündeki `.env` dosyasına kendi Supabase projenizin değerleriyle ekleyin.

| Değişken | Değer |
| --- | --- |
| `DATABASE_URL` | Supabase **Session pooler** bağlantı dizesi |
| `SUPABASE_URL` | Supabase proje adresi |
| `SUPABASE_PUBLISHABLE_KEY` | Aynı projenin publishable anahtarı |

```sh
npm run dev
```

Bu komutun bağlandığı veritabanında yaptığınız değişiklikler, aynı veritabanını kullanan ekip üyelerine de yansır.

## Mimari

React arayüzü FastAPI ile JSON API üzerinden iletişim kurar. FastAPI, ekip modunda Supabase’in açık imza anahtarlarıyla erişim belirteçlerini doğrular ve veritabanına SQLAlchemy Core üzerinden bağlanır. Yerel modda oturumu FastAPI açar ve veriler SQLite’ta saklanır.

```mermaid
flowchart LR
    accTitle: Ordo uygulama mimarisi
    accDescr: React arayüzü FastAPI ile konuşur. Ekip modunda Supabase Auth oturumu yönetir ve PostgreSQL verileri saklar. Yerel modda FastAPI kendi oturumunu açar ve SQLite kullanır.

    Web("Tarayıcı<br/>React · TypeScript") -->|"JSON /api"| Api("FastAPI<br/>Python · SQLAlchemy Core")
    Web <-->|"Ekip oturumu"| Auth
    Api -->|"İmza anahtarları · JWKS"| Auth
    Api -->|"Session pooler"| Postgres
    Api -->|"Yerel mod"| SQLite[("SQLite")]

    subgraph Cloud["Supabase · ekip modu"]
        Auth("Supabase Auth")
        Postgres[("PostgreSQL")]
    end

    classDef app fill:#E8F1FB,stroke:#527399,color:#163655
    classDef shared fill:#E0F4EB,stroke:#40826B,color:#154D3B
    classDef local fill:#FFF1DB,stroke:#A2763D,color:#5B3A13
    class Web,Api app
    class Auth,Postgres shared
    class SQLite local
    style Cloud fill:#F0F7F4,stroke:#8BA99D,color:#154D3B
```

### Kayıt ilişkileri

Bir kuruluşun birden çok kişisi ve fırsatı olabilir. Fırsata ana kişi eklemek isteğe bağlıdır. Bir etkinlik kişiye, fırsata veya her ikisine bağlanabilir. Silinen kayıtların bağlantıları kaldırılır ve ilişkili kayıtlar korunur. [Kayıt kuralları](docs/specs/records.md)

```mermaid
erDiagram
    accTitle: Ordo CRM kayıt ilişkileri
    accDescr: Kuruluşlar kişilere ve fırsatlara, etkinlikler ise kişilere ve fırsatlara bağlanır.
    direction LR

    KURULUS["Kuruluş"]
    KISI["Kişi"]
    FIRSAT["Fırsat"]
    ETKINLIK["Etkinlik"]

    KURULUS o|..o{ KISI : "kişileri"
    KURULUS o|..o{ FIRSAT : "fırsatları"
    KISI o|..o{ FIRSAT : "ana kişi"
    KISI o|..o{ ETKINLIK : "kişi geçmişi"
    FIRSAT o|..o{ ETKINLIK : "fırsat geçmişi"

    classDef record fill:#E8F1FB,stroke:#527399,color:#163655
    class KURULUS,KISI,FIRSAT,ETKINLIK record
```

### Depo yapısı

| Konum | İçerik |
| --- | --- |
| [`frontend/src/`](frontend/src/) | React ekranları, formlar, çeviriler ve API istemcisi |
| [`backend/ordo/`](backend/ordo/) | FastAPI rotaları, kimlik doğrulama, iş kuralları ve Alembic geçişleri |
| [`backend/tests/`](backend/tests/) ve [`e2e/`](e2e/) | pytest ve Playwright testleri. Vitest testleri arayüz kaynak dosyalarının yanında bulunur. |
| [`docs/`](docs/) | Ürün şartnamesi, teknik yığın ve geliştirme durumu |

## Dağıtım

Depo, Render için tek bir Docker web servisi tanımlar. Docker imajı React arayüzünü derler. FastAPI, arayüzü ve API’yi aynı adresten sunar. Servis açılışta Alembic geçişlerini uygular ve ilk başlangıçta örnek verileri yükler. Render panelinde yukarıdaki üç Supabase ayarı tanımlanır. Servis sağlığı `GET /api/health` üzerinden denetlenir. [Render yapılandırması](render.yaml) · [Dockerfile](Dockerfile)

## Doğrulama

Uçtan uca testler **Google Chrome** kullanır. Tam denetim için ayrıca **Gitleaks** gerekir.

| Komut | Kapsam |
| --- | --- |
| `npm run check` | Biçim ve lint, tip denetimi, gizli bilgi taraması ve tüm testler |
| `npm test` | Sırasıyla pytest, Vitest ve Playwright. Arka ve ön yüz birim testlerinde en az %80 kapsam gerekir. |
| `npm run check:quick` | Lint ve tip denetimi |
| `npm run format` | Biçimlendirme ve otomatik uygulanabilen lint düzeltmeleri |
| `npm run books:check` | Ekip veritabanındaki her şirketin defterinde yedi denetimi yalnızca okuyarak çalıştırır (deploy sonrası). Yerel dosya için `npm run books:check:local`. |

Testler geçici SQLite veritabanları kullanır. GitHub Actions, hızlı denetimleri ve gizli bilgi taramasını çalıştırır. [Test stratejisi](docs/specs/testing.md)

Yerel örnek verileri geri yüklemek için `npm run seed:local` çalıştırılabilir. Komut mevcut yerel veritabanını önce `data/backups/` altında yedekler. **`npm run seed` ekip veritabanındaki CRM kayıtlarını herkes için örnek verilerle değiştirir.** Supabase proje kimliğiyle onay ister ve dosya yedeği oluşturmaz. [Veri sıfırlama davranışı](docs/specs/architecture.md#data-storage)

## Proje belgeleri

- [Ürün şartnamesi ve kapsam](docs/spec.md)
- [Teknik yığın ve bağımlılıklar](docs/TECH_STACK.md)
- [Kod standartları](docs/CODE_STANDARDS.md)
- [Geliştirme durumu ve açık işler](docs/STATUS.md)
