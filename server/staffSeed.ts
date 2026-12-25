/**
 * Internal staff seed (generated 2026-12-25 by scripts/export-staff-seed.ts). Do not edit by hand.
 * Used for sign-in when Supabase is not connected (trial mode).
 * Holds scrypt password HASHES only; plain-text passwords never enter the code.
 * Regenerate: npm run accounts:create  (or npm run accounts:export)
 */
import type { StaffRow } from './auth.js';

export const STAFF_SEED: StaffRow[] = [
  {
    "id": "staff-pdrrmo",
    "username": "pdrrmo.admin",
    "display_name": "Provincial PDRRMO Admin",
    "role": "admin",
    "lgu_id": null,
    "staff_group": "Provincial",
    "office": "Albay Provincial Disaster Risk Reduction & Management Office",
    "active": true,
    "password_hash": "scrypt$16384$8$1$9XhbLjgIaQdz679PYfELmQ==$a0LOejmK3iqSv88JqPnpaPjhlrAZJmD39zy7L0A3ofBFjX2yJpK7VuSnNWcBSg7gSPKE7Bpu/HIPmpuUznbPog=="
  },
  {
    "id": "staff-legazpi",
    "username": "legazpi.cdrrmo",
    "display_name": "Legazpi City Operator",
    "role": "lgu",
    "lgu_id": "legazpi",
    "staff_group": "Component cities",
    "office": "Legazpi City CDRRMO",
    "active": true,
    "password_hash": "scrypt$16384$8$1$9KcqHNi3IT6bsBcsfhEphg==$cZ9OIcgzvSHZvkBwMvUacXlE5RsHY1dmlQOraw+cOR/oz6OIqZFWZUpqMyi18RFVp7mhtWAJfe/rKt92DXc5TQ=="
  },
  {
    "id": "staff-ligao",
    "username": "ligao.cdrrmo",
    "display_name": "Ligao City Operator",
    "role": "lgu",
    "lgu_id": "ligao",
    "staff_group": "Component cities",
    "office": "Ligao City CDRRMO",
    "active": true,
    "password_hash": "scrypt$16384$8$1$HeKYIqNTAt3Eq+0YtWDjdg==$WvLyQ+y6MilMbQ1cpyHdAVnQK6tM8lJzqC9pkHaZj/u4qQDiUDxxDMgQUa3copBro1RFrWM0wD5lh0hk5JkMkA=="
  },
  {
    "id": "staff-tabaco",
    "username": "tabaco.cdrrmo",
    "display_name": "Tabaco City Operator",
    "role": "lgu",
    "lgu_id": "tabaco",
    "staff_group": "Component cities",
    "office": "Tabaco City CDRRMO",
    "active": true,
    "password_hash": "scrypt$16384$8$1$9um5XXufmotGn5n1fyN28g==$mVJb6fp6LlG2cEKboWxTsV0C2eLryZUwxz7UDd9nFSbXC6vTs0Tk/9tCXNy5KSeT0L7jIsWgGgUIqtRLHOjLRQ=="
  },
  {
    "id": "staff-bacacay",
    "username": "bacacay.mdrrmo",
    "display_name": "Bacacay Operator",
    "role": "lgu",
    "lgu_id": "bacacay",
    "staff_group": "Municipalities",
    "office": "Bacacay MDRRMO",
    "active": true,
    "password_hash": "scrypt$16384$8$1$N5RPB//GQc5jh/1H4JwDOg==$fbVC5gm3DrajoN5UQO756l5PThbN7R5qmbr70JrbIzwXoH8P+E6ngvi8TliaehA46qcDzrqu40oitxe3rMzn9w=="
  },
  {
    "id": "staff-camalig",
    "username": "camalig.mdrrmo",
    "display_name": "Camalig Operator",
    "role": "lgu",
    "lgu_id": "camalig",
    "staff_group": "Municipalities",
    "office": "Camalig MDRRMO",
    "active": true,
    "password_hash": "scrypt$16384$8$1$Wu/iSD5hqHN9FphsUycSAA==$RT1N3tgbVPeq1AGV6VxchXX5tuCSIS5ELJWlbpS4hnIrNvEdkr6v+NZ7Ox+T2krmAlMZI1zVzTDpiHsqMOiXHA=="
  },
  {
    "id": "staff-daraga",
    "username": "daraga.mdrrmo",
    "display_name": "Daraga Operator",
    "role": "lgu",
    "lgu_id": "daraga",
    "staff_group": "Municipalities",
    "office": "Daraga MDRRMO",
    "active": true,
    "password_hash": "scrypt$16384$8$1$LZ854QNUTXFYp48Fm0LJCw==$pX04vpe2dixiosAeocMbrIl5tv/VrnGfMAU7b6wSTr+E8Fe+p1zK/9LNa6R5Yct2lAxSBAZ8Tsyjp8UqRxdpOg=="
  },
  {
    "id": "staff-guinobatan",
    "username": "guinobatan.mdrrmo",
    "display_name": "Guinobatan Operator",
    "role": "lgu",
    "lgu_id": "guinobatan",
    "staff_group": "Municipalities",
    "office": "Guinobatan MDRRMO",
    "active": true,
    "password_hash": "scrypt$16384$8$1$GIQaBOLuXqcRDqJ+mbAkhA==$815Rg//8eZLpo9EyPt3DxwZvVTHMxUARLMMzdibCJx2DtbJTVBkQ9A1TFf+MftB8hq/kZgJuAscJRVoy3AE7IA=="
  },
  {
    "id": "staff-jovellar",
    "username": "jovellar.mdrrmo",
    "display_name": "Jovellar Operator",
    "role": "lgu",
    "lgu_id": "jovellar",
    "staff_group": "Municipalities",
    "office": "Jovellar MDRRMO",
    "active": true,
    "password_hash": "scrypt$16384$8$1$5VU2GrTKtDm7FBYd6hN9SA==$cIDpzZNbMP+PDFVaytdAxHNVBzVIFwdhv8/c2nlP1I315729mo4vK68z5ROq0JN4vUCgw3JDouMYUHO6RAkkww=="
  },
  {
    "id": "staff-libon",
    "username": "libon.mdrrmo",
    "display_name": "Libon Operator",
    "role": "lgu",
    "lgu_id": "libon",
    "staff_group": "Municipalities",
    "office": "Libon MDRRMO",
    "active": true,
    "password_hash": "scrypt$16384$8$1$fwJR679+OExGXx+0iTEMYQ==$Dph2hOKw2IYSVjWd/fvsVq62kTmE0oEqDAm2zqubxYCjE70RJ1bU472Xews5k0OUNG+TUb6ZdKsEqQM9sv4FPA=="
  },
  {
    "id": "staff-malilipot",
    "username": "malilipot.mdrrmo",
    "display_name": "Malilipot Operator",
    "role": "lgu",
    "lgu_id": "malilipot",
    "staff_group": "Municipalities",
    "office": "Malilipot MDRRMO",
    "active": true,
    "password_hash": "scrypt$16384$8$1$gjbrl56stpVAA0h4ScoAWA==$PgYF1gnNbm8x7LQdqiIwvKVl2292mlwlZ8OK4CwmzvdFLUqUUQkWhc35MKFmpAg47F0fJx4aYM8tlVoHkMGiJw=="
  },
  {
    "id": "staff-malinao",
    "username": "malinao.mdrrmo",
    "display_name": "Malinao Operator",
    "role": "lgu",
    "lgu_id": "malinao",
    "staff_group": "Municipalities",
    "office": "Malinao MDRRMO",
    "active": true,
    "password_hash": "scrypt$16384$8$1$lVlVh/LU0amWT6j2OIncdw==$x2K6YHzUzSBuxXg5YCAjf+gt72aBd4+AmCi0Ke7h7sG2eNWEfiIKJVH8pxJWi1ZlgaoRazyD4KIVOS4t0WoIHA=="
  },
  {
    "id": "staff-manito",
    "username": "manito.mdrrmo",
    "display_name": "Manito Operator",
    "role": "lgu",
    "lgu_id": "manito",
    "staff_group": "Municipalities",
    "office": "Manito MDRRMO",
    "active": true,
    "password_hash": "scrypt$16384$8$1$LYL2Dhp4uiGBgjk/1rUKxQ==$pi9ZAuHzSPc8/AMVR6dVghRTBHrIdVnLNL+CUodp/cts9ATi28dAEeBeMPS5rrXSVVgstgVVHFjfs/CWpsQTHg=="
  },
  {
    "id": "staff-oas",
    "username": "oas.mdrrmo",
    "display_name": "Oas Operator",
    "role": "lgu",
    "lgu_id": "oas",
    "staff_group": "Municipalities",
    "office": "Oas MDRRMO",
    "active": true,
    "password_hash": "scrypt$16384$8$1$dM30El/zw1FALlQOyNjStQ==$aKWbn8v/cDU4W7CcqoQD/TuTVqmMf3aU9hplJ3A8KcuATY1A4KY2jQdoQpOq0a5OFpF+qlcNWtHoy7qtkFMhoQ=="
  },
  {
    "id": "staff-pioduran",
    "username": "pioduran.mdrrmo",
    "display_name": "Pio Duran Operator",
    "role": "lgu",
    "lgu_id": "pioduran",
    "staff_group": "Municipalities",
    "office": "Pio Duran MDRRMO",
    "active": true,
    "password_hash": "scrypt$16384$8$1$1bKYBCP+B2XZg4TiqOTFkg==$STJTBtkut/hx4bimeuKqeG/DN7/e6Q2dR6U4uSXTouDex8rzMkEYWpd9H057Lq+OF9c5DYgWLYwPTzTUl2dTRg=="
  },
  {
    "id": "staff-polangui",
    "username": "polangui.mdrrmo",
    "display_name": "Polangui Operator",
    "role": "lgu",
    "lgu_id": "polangui",
    "staff_group": "Municipalities",
    "office": "Polangui MDRRMO",
    "active": true,
    "password_hash": "scrypt$16384$8$1$Df932/Ld3x2EIGNSLM5Xgg==$eeGvbysDSTwKE1yDLC8Ns7VVbpbik9Sxrub5cPxVSnknkNCjwSrcRzJcXkNS4j1jjC1dFqLp/3x2GXqSXivWLQ=="
  },
  {
    "id": "staff-rapurapu",
    "username": "rapurapu.mdrrmo",
    "display_name": "Rapu-Rapu Operator",
    "role": "lgu",
    "lgu_id": "rapurapu",
    "staff_group": "Municipalities",
    "office": "Rapu-Rapu MDRRMO",
    "active": true,
    "password_hash": "scrypt$16384$8$1$9Xzpwregr2mUthqYe68Rvg==$Z0LAq56jfFQMzjqt8/tWEPYo7qClpYM7jgV0SgctVHE7ZziEYp+Of8x33JXP3HUwEmlI5TKWa1tyI2FYS9MYYg=="
  },
  {
    "id": "staff-santodomingo",
    "username": "santodomingo.mdrrmo",
    "display_name": "Santo Domingo Operator",
    "role": "lgu",
    "lgu_id": "santodomingo",
    "staff_group": "Municipalities",
    "office": "Santo Domingo MDRRMO",
    "active": true,
    "password_hash": "scrypt$16384$8$1$qLZG4etJnfBsb7vodbXCmA==$97XFJDqCBYXNjPFk3+M0jzcH0vXtCKdgO9hfW7ufeubBcB1CDvJDzBPw2WHWoc30MxukWC5v+9OGJXG8EAPBwg=="
  },
  {
    "id": "staff-tiwi",
    "username": "tiwi.mdrrmo",
    "display_name": "Tiwi Operator",
    "role": "lgu",
    "lgu_id": "tiwi",
    "staff_group": "Municipalities",
    "office": "Tiwi MDRRMO",
    "active": true,
    "password_hash": "scrypt$16384$8$1$y8jwXXAOWW9WtZPdDu3DTw==$dU8A3Hc+gMTWrXTJEUmWVECZc++o0h1pN2DjEr46HSLUT3jT0Mu0rVeBv2ExRLPOR1I96N4yrP+vJzFyHamCEA=="
  }
];
