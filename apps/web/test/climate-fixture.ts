import type { ClimateResponse } from '@weatherhub/shared'

// GET /api/climate for Kraków on 2026-12-20 (ERA5 normals), as production
// answered it; the fetch time is set to 15:00 local.
const KRAKOW: ClimateResponse = {
  location: {
    latitude: 50.1,
    longitude: 19.9,
    timezone: 'Europe/Warsaw',
    utcOffsetSeconds: 3600
  },
  normals: {
    status: 'ready',
    source: 'era5',
    period: {
      from: 1991,
      to: 2020
    },
    cell: {
      latitude: 50,
      longitude: 20
    },
    pending: false
  },
  days: [
    {
      date: '2026-11-20',
      forecast: false,
      actual: {
        temperatureMax: 9.6,
        temperatureMin: 5.8,
        temperatureMean: 7.7,
        precipitation: 4.3,
        snowfall: 0
      },
      normal: {
        temperatureMax: {
          mean: 6.6,
          p10: 0.3,
          p90: 13.2,
          record: 14.6,
          recordYear: 2009
        },
        temperatureMin: {
          mean: 0.5,
          p10: -4.5,
          p90: 5.6,
          record: -12.7,
          recordYear: 1993
        },
        temperatureMean: {
          mean: 3.4,
          p10: -1.5,
          p90: 8.4
        },
        precipitation: {
          mean: 1.5,
          p90: 4.9,
          wetShare: 0.35,
          record: 13.5,
          recordYear: 2015
        },
        snowfall: {
          mean: 0.4,
          record: 8.3,
          recordYear: 1999
        }
      }
    },
    {
      date: '2026-11-21',
      forecast: false,
      actual: {
        temperatureMax: 6.1,
        temperatureMin: 3,
        temperatureMean: 3.9,
        precipitation: 6,
        snowfall: 0
      },
      normal: {
        temperatureMax: {
          mean: 6.3,
          p10: 0.3,
          p90: 13.1,
          record: 17.2,
          recordYear: 2016
        },
        temperatureMin: {
          mean: 0.3,
          p10: -4.5,
          p90: 5.5,
          record: -15.3,
          recordYear: 1995
        },
        temperatureMean: {
          mean: 3.3,
          p10: -1.6,
          p90: 8.3
        },
        precipitation: {
          mean: 1.5,
          p90: 4.8,
          wetShare: 0.34,
          record: 8.9,
          recordYear: 2015
        },
        snowfall: {
          mean: 0.4,
          record: 2.5,
          recordYear: 2004
        }
      }
    },
    {
      date: '2026-11-22',
      forecast: false,
      actual: {
        temperatureMax: 5.1,
        temperatureMin: -0.7,
        temperatureMean: 2.6,
        precipitation: 0.2,
        snowfall: 0
      },
      normal: {
        temperatureMax: {
          mean: 6.1,
          p10: 0.2,
          p90: 12.9,
          record: 15.4,
          recordYear: 2016
        },
        temperatureMin: {
          mean: 0.1,
          p10: -4.8,
          p90: 5.4,
          record: -16.3,
          recordYear: 1995
        },
        temperatureMean: {
          mean: 3,
          p10: -2,
          p90: 8.2
        },
        precipitation: {
          mean: 1.5,
          p90: 4.8,
          wetShare: 0.35,
          record: 12.1,
          recordYear: 2010
        },
        snowfall: {
          mean: 0.4,
          record: 2.3,
          recordYear: 2005
        }
      }
    },
    {
      date: '2026-11-23',
      forecast: false,
      actual: {
        temperatureMax: 1.6,
        temperatureMin: -0.9,
        temperatureMean: 0.5,
        precipitation: 1.7,
        snowfall: 0.35
      },
      normal: {
        temperatureMax: {
          mean: 5.8,
          p10: -0.1,
          p90: 12.5,
          record: 14.6,
          recordYear: 2016
        },
        temperatureMin: {
          mean: -0.1,
          p10: -5.2,
          p90: 5.2,
          record: -15.6,
          recordYear: 1995
        },
        temperatureMean: {
          mean: 2.8,
          p10: -2.3,
          p90: 8
        },
        precipitation: {
          mean: 1.5,
          p90: 4.6,
          wetShare: 0.34,
          record: 18.2,
          recordYear: 1999
        },
        snowfall: {
          mean: 0.4,
          record: 12.7,
          recordYear: 1999
        }
      }
    },
    {
      date: '2026-11-24',
      forecast: false,
      actual: {
        temperatureMax: 1.1,
        temperatureMin: -0.9,
        temperatureMean: 0.2,
        precipitation: 1.8,
        snowfall: 1.05
      },
      normal: {
        temperatureMax: {
          mean: 5.5,
          p10: -0.2,
          p90: 12.4,
          record: 14.4,
          recordYear: 2003
        },
        temperatureMin: {
          mean: -0.3,
          p10: -5.5,
          p90: 4.9,
          record: -14.3,
          recordYear: 1995
        },
        temperatureMean: {
          mean: 2.6,
          p10: -2.6,
          p90: 7.9
        },
        precipitation: {
          mean: 1.4,
          p90: 4.4,
          wetShare: 0.32,
          record: 12.6,
          recordYear: 1999
        },
        snowfall: {
          mean: 0.4,
          record: 9,
          recordYear: 1999
        }
      }
    },
    {
      date: '2026-11-25',
      forecast: false,
      actual: {
        temperatureMax: 1.4,
        temperatureMin: -1.3,
        temperatureMean: -0.1,
        precipitation: 0.2,
        snowfall: 0
      },
      normal: {
        temperatureMax: {
          mean: 5.2,
          p10: -0.5,
          p90: 12,
          record: 13.6,
          recordYear: 2009
        },
        temperatureMin: {
          mean: -0.5,
          p10: -5.9,
          p90: 4.6,
          record: -6.9,
          recordYear: 1995
        },
        temperatureMean: {
          mean: 2.3,
          p10: -2.8,
          p90: 7.6
        },
        precipitation: {
          mean: 1.3,
          p90: 4.4,
          wetShare: 0.3,
          record: 8.8,
          recordYear: 2007
        },
        snowfall: {
          mean: 0.4,
          record: 2.9,
          recordYear: 2013
        }
      }
    },
    {
      date: '2026-11-26',
      forecast: false,
      actual: {
        temperatureMax: 0.4,
        temperatureMin: -1.8,
        temperatureMean: -0.8,
        precipitation: 4.4,
        snowfall: 2.1
      },
      normal: {
        temperatureMax: {
          mean: 5.1,
          p10: -0.5,
          p90: 11.8,
          record: 15.7,
          recordYear: 2006
        },
        temperatureMin: {
          mean: -0.7,
          p10: -6,
          p90: 4.4,
          record: -9.5,
          recordYear: 1995
        },
        temperatureMean: {
          mean: 2.1,
          p10: -2.8,
          p90: 7.4
        },
        precipitation: {
          mean: 1.3,
          p90: 4.1,
          wetShare: 0.3,
          record: 8,
          recordYear: 2001
        },
        snowfall: {
          mean: 0.5,
          record: 5.7,
          recordYear: 2001
        }
      }
    },
    {
      date: '2026-11-27',
      forecast: false,
      actual: {
        temperatureMax: -1.1,
        temperatureMin: -1.9,
        temperatureMean: -1.5,
        precipitation: 8.1,
        snowfall: 2.94
      },
      normal: {
        temperatureMax: {
          mean: 4.9,
          p10: -0.6,
          p90: 11.4,
          record: 15.4,
          recordYear: 2003
        },
        temperatureMin: {
          mean: -0.9,
          p10: -6,
          p90: 3.9,
          record: -12.1,
          recordYear: 2001
        },
        temperatureMean: {
          mean: 1.9,
          p10: -3,
          p90: 7
        },
        precipitation: {
          mean: 1.3,
          p90: 4,
          wetShare: 0.29,
          record: 6.1,
          recordYear: 2007
        },
        snowfall: {
          mean: 0.5,
          record: 4.4,
          recordYear: 2007
        }
      }
    },
    {
      date: '2026-11-28',
      forecast: false,
      actual: {
        temperatureMax: -1.9,
        temperatureMin: -6.1,
        temperatureMean: -3.5,
        precipitation: 0.3,
        snowfall: 0
      },
      normal: {
        temperatureMax: {
          mean: 4.8,
          p10: -0.5,
          p90: 10.9,
          record: 14.7,
          recordYear: 2003
        },
        temperatureMin: {
          mean: -1,
          p10: -6,
          p90: 3.8,
          record: -11.3,
          recordYear: 2007
        },
        temperatureMean: {
          mean: 1.8,
          p10: -2.8,
          p90: 7
        },
        precipitation: {
          mean: 1.2,
          p90: 3.6,
          wetShare: 0.28,
          record: 2.9,
          recordYear: 2020
        },
        snowfall: {
          mean: 0.4,
          record: 1.8,
          recordYear: 2005
        }
      }
    },
    {
      date: '2026-11-29',
      forecast: false,
      actual: {
        temperatureMax: -4.4,
        temperatureMin: -10.7,
        temperatureMean: -7.7,
        precipitation: 0,
        snowfall: 0
      },
      normal: {
        temperatureMax: {
          mean: 4.7,
          p10: -0.5,
          p90: 10.7,
          record: 13.1,
          recordYear: 2009
        },
        temperatureMin: {
          mean: -1,
          p10: -6,
          p90: 3.7,
          record: -12.7,
          recordYear: 2007
        },
        temperatureMean: {
          mean: 1.8,
          p10: -2.6,
          p90: 6.7
        },
        precipitation: {
          mean: 1.2,
          p90: 3.6,
          wetShare: 0.27,
          record: 16.2,
          recordYear: 2010
        },
        snowfall: {
          mean: 0.5,
          record: 11.3,
          recordYear: 2010
        }
      }
    },
    {
      date: '2026-11-30',
      forecast: false,
      actual: {
        temperatureMax: -5.5,
        temperatureMin: -13.6,
        temperatureMean: -9.8,
        precipitation: 0,
        snowfall: 0
      },
      normal: {
        temperatureMax: {
          mean: 4.6,
          p10: -0.5,
          p90: 10.5,
          record: 15.1,
          recordYear: 2009
        },
        temperatureMin: {
          mean: -1.1,
          p10: -6,
          p90: 3.5,
          record: -12.7,
          recordYear: 2010
        },
        temperatureMean: {
          mean: 1.7,
          p10: -2.8,
          p90: 6.5
        },
        precipitation: {
          mean: 1.2,
          p90: 3.6,
          wetShare: 0.27,
          record: 10.5,
          recordYear: 2017
        },
        snowfall: {
          mean: 0.5,
          record: 7.4,
          recordYear: 2017
        }
      }
    },
    {
      date: '2026-12-01',
      forecast: false,
      actual: {
        temperatureMax: -4.4,
        temperatureMin: -13.6,
        temperatureMean: -9.8,
        precipitation: 0,
        snowfall: 0
      },
      normal: {
        temperatureMax: {
          mean: 4.4,
          p10: -0.6,
          p90: 10.3,
          record: 11.7,
          recordYear: 2009
        },
        temperatureMin: {
          mean: -1.2,
          p10: -6.1,
          p90: 3.5,
          record: -13,
          recordYear: 2010
        },
        temperatureMean: {
          mean: 1.6,
          p10: -3,
          p90: 6.5
        },
        precipitation: {
          mean: 1.1,
          p90: 3.7,
          wetShare: 0.28,
          record: 15.2,
          recordYear: 2016
        },
        snowfall: {
          mean: 0.4,
          record: 6.7,
          recordYear: 2016
        }
      }
    },
    {
      date: '2026-12-02',
      forecast: false,
      actual: {
        temperatureMax: -3.4,
        temperatureMin: -14.2,
        temperatureMean: -9.7,
        precipitation: 0,
        snowfall: 0
      },
      normal: {
        temperatureMax: {
          mean: 4.3,
          p10: -0.7,
          p90: 10.2,
          record: 11,
          recordYear: 2011
        },
        temperatureMin: {
          mean: -1.2,
          p10: -6.2,
          p90: 3.7,
          record: -9,
          recordYear: 1998
        },
        temperatureMean: {
          mean: 1.5,
          p10: -3.3,
          p90: 6.4
        },
        precipitation: {
          mean: 1.1,
          p90: 3.6,
          wetShare: 0.28,
          record: 7.5,
          recordYear: 2016
        },
        snowfall: {
          mean: 0.4,
          record: 1.1,
          recordYear: 2012
        }
      }
    },
    {
      date: '2026-12-03',
      forecast: false,
      actual: {
        temperatureMax: -0.8,
        temperatureMin: -11.5,
        temperatureMean: -4.5,
        precipitation: 0.8,
        snowfall: 0
      },
      normal: {
        temperatureMax: {
          mean: 4.1,
          p10: -1.1,
          p90: 9.8,
          record: 11.7,
          recordYear: 1992
        },
        temperatureMin: {
          mean: -1.4,
          p10: -6.3,
          p90: 3.5,
          record: -10.9,
          recordYear: 1998
        },
        temperatureMean: {
          mean: 1.3,
          p10: -3.5,
          p90: 6.3
        },
        precipitation: {
          mean: 1.1,
          p90: 3.3,
          wetShare: 0.29,
          record: 7.2,
          recordYear: 2010
        },
        snowfall: {
          mean: 0.4,
          record: 5.1,
          recordYear: 2010
        }
      }
    },
    {
      date: '2026-12-04',
      forecast: false,
      actual: {
        temperatureMax: -0.2,
        temperatureMin: -1.8,
        temperatureMean: -0.9,
        precipitation: 0,
        snowfall: 0
      },
      normal: {
        temperatureMax: {
          mean: 3.9,
          p10: -1.3,
          p90: 9.4,
          record: 10.7,
          recordYear: 1999
        },
        temperatureMin: {
          mean: -1.5,
          p10: -6.4,
          p90: 3.4,
          record: -13.9,
          recordYear: 2010
        },
        temperatureMean: {
          mean: 1.2,
          p10: -3.6,
          p90: 6.3
        },
        precipitation: {
          mean: 1.1,
          p90: 3.3,
          wetShare: 0.3,
          record: 5.2,
          recordYear: 2018
        },
        snowfall: {
          mean: 0.4,
          record: 2.2,
          recordYear: 1997
        }
      }
    },
    {
      date: '2026-12-05',
      forecast: false,
      actual: {
        temperatureMax: 0.6,
        temperatureMin: -2.1,
        temperatureMean: -0.7,
        precipitation: 0.3,
        snowfall: 0
      },
      normal: {
        temperatureMax: {
          mean: 3.9,
          p10: -1.3,
          p90: 9.4,
          record: 12.5,
          recordYear: 2020
        },
        temperatureMin: {
          mean: -1.6,
          p10: -6.6,
          p90: 3.4,
          record: -16.6,
          recordYear: 2010
        },
        temperatureMean: {
          mean: 1.2,
          p10: -3.8,
          p90: 6.3
        },
        precipitation: {
          mean: 1.2,
          p90: 3.6,
          wetShare: 0.31,
          record: 7.2,
          recordYear: 1991
        },
        snowfall: {
          mean: 0.4,
          record: 4.1,
          recordYear: 1991
        }
      }
    },
    {
      date: '2026-12-06',
      forecast: false,
      actual: {
        temperatureMax: 0.2,
        temperatureMin: -2.1,
        temperatureMean: -1.1,
        precipitation: 0,
        snowfall: 0
      },
      normal: {
        temperatureMax: {
          mean: 3.8,
          p10: -1.8,
          p90: 9.4,
          record: 14.8,
          recordYear: 2006
        },
        temperatureMin: {
          mean: -1.7,
          p10: -7.4,
          p90: 3.4,
          record: -10.5,
          recordYear: 2012
        },
        temperatureMean: {
          mean: 1.1,
          p10: -4.1,
          p90: 6.3
        },
        precipitation: {
          mean: 1.2,
          p90: 3.9,
          wetShare: 0.31,
          record: 22.2,
          recordYear: 1992
        },
        snowfall: {
          mean: 0.4,
          record: 11.6,
          recordYear: 1992
        }
      }
    },
    {
      date: '2026-12-07',
      forecast: false,
      actual: {
        temperatureMax: -0.9,
        temperatureMin: -2.2,
        temperatureMean: -1.6,
        precipitation: 0.1,
        snowfall: 0.07
      },
      normal: {
        temperatureMax: {
          mean: 3.7,
          p10: -2,
          p90: 9.4,
          record: 10.8,
          recordYear: 2007
        },
        temperatureMin: {
          mean: -1.7,
          p10: -7.6,
          p90: 3.4,
          record: -14,
          recordYear: 2012
        },
        temperatureMean: {
          mean: 1,
          p10: -4.3,
          p90: 6.3
        },
        precipitation: {
          mean: 1.3,
          p90: 4,
          wetShare: 0.3,
          record: 10,
          recordYear: 2005
        },
        snowfall: {
          mean: 0.4,
          record: 4.2,
          recordYear: 2005
        }
      }
    },
    {
      date: '2026-12-08',
      forecast: false,
      actual: {
        temperatureMax: 1.6,
        temperatureMin: -2.5,
        temperatureMean: -0.7,
        precipitation: 1.6,
        snowfall: 0.77
      },
      normal: {
        temperatureMax: {
          mean: 3.6,
          p10: -2.2,
          p90: 9.4,
          record: 14.9,
          recordYear: 2006
        },
        temperatureMin: {
          mean: -1.7,
          p10: -8.4,
          p90: 3.4,
          record: -17.8,
          recordYear: 2012
        },
        temperatureMean: {
          mean: 1,
          p10: -4.7,
          p90: 6.2
        },
        precipitation: {
          mean: 1.2,
          p90: 3.9,
          wetShare: 0.31,
          record: 5,
          recordYear: 2011
        },
        snowfall: {
          mean: 0.4,
          record: 3,
          recordYear: 1998
        }
      }
    },
    {
      date: '2026-12-09',
      forecast: false,
      actual: {
        temperatureMax: 0.3,
        temperatureMin: -1.5,
        temperatureMean: -0.6,
        precipitation: 0.9,
        snowfall: 0.42
      },
      normal: {
        temperatureMax: {
          mean: 3.5,
          p10: -2.3,
          p90: 9.3,
          record: 15.9,
          recordYear: 2006
        },
        temperatureMin: {
          mean: -1.8,
          p10: -8.5,
          p90: 3.4,
          record: -17.5,
          recordYear: 1991
        },
        temperatureMean: {
          mean: 0.9,
          p10: -5,
          p90: 6.1
        },
        precipitation: {
          mean: 1.2,
          p90: 3.9,
          wetShare: 0.32,
          record: 14.1,
          recordYear: 2013
        },
        snowfall: {
          mean: 0.4,
          record: 3.2,
          recordYear: 1998
        }
      }
    },
    {
      date: '2026-12-10',
      forecast: false,
      actual: {
        temperatureMax: 2.6,
        temperatureMin: -0.5,
        temperatureMean: 1.1,
        precipitation: 2.5,
        snowfall: 0.35
      },
      normal: {
        temperatureMax: {
          mean: 3.4,
          p10: -2.5,
          p90: 9,
          record: 9.7,
          recordYear: 1999
        },
        temperatureMin: {
          mean: -1.9,
          p10: -9.1,
          p90: 3.2,
          record: -17.8,
          recordYear: 1991
        },
        temperatureMean: {
          mean: 0.8,
          p10: -5.3,
          p90: 6.1
        },
        precipitation: {
          mean: 1.2,
          p90: 3.9,
          wetShare: 0.32,
          record: 4.7,
          recordYear: 2007
        },
        snowfall: {
          mean: 0.4,
          record: 2.5,
          recordYear: 2010
        }
      }
    },
    {
      date: '2026-12-11',
      forecast: false,
      actual: {
        temperatureMax: 3.9,
        temperatureMin: -2.3,
        temperatureMean: 1.2,
        precipitation: 3.4,
        snowfall: 0
      },
      normal: {
        temperatureMax: {
          mean: 3.3,
          p10: -2.5,
          p90: 8.8,
          record: 12.3,
          recordYear: 2017
        },
        temperatureMin: {
          mean: -2,
          p10: -9.4,
          p90: 3.4,
          record: -16,
          recordYear: 1998
        },
        temperatureMean: {
          mean: 0.7,
          p10: -5.5,
          p90: 5.9
        },
        precipitation: {
          mean: 1.2,
          p90: 3.9,
          wetShare: 0.32,
          record: 6.3,
          recordYear: 1994
        },
        snowfall: {
          mean: 0.4,
          record: 3.5,
          recordYear: 2010
        }
      }
    },
    {
      date: '2026-12-12',
      forecast: false,
      actual: {
        temperatureMax: 0.1,
        temperatureMin: -2.4,
        temperatureMean: -0.9,
        precipitation: 6.5,
        snowfall: 2.59
      },
      normal: {
        temperatureMax: {
          mean: 3.2,
          p10: -2.6,
          p90: 8.8,
          record: 13.4,
          recordYear: 2017
        },
        temperatureMin: {
          mean: -2,
          p10: -9.6,
          p90: 3.4,
          record: -14.8,
          recordYear: 1998
        },
        temperatureMean: {
          mean: 0.7,
          p10: -5.5,
          p90: 5.9
        },
        precipitation: {
          mean: 1.3,
          p90: 4,
          wetShare: 0.33,
          record: 10.6,
          recordYear: 1997
        },
        snowfall: {
          mean: 0.5,
          record: 5.3,
          recordYear: 2010
        }
      }
    },
    {
      date: '2026-12-13',
      forecast: false,
      actual: {
        temperatureMax: 1.1,
        temperatureMin: -7,
        temperatureMean: -1.6,
        precipitation: 4.6,
        snowfall: 1.89
      },
      normal: {
        temperatureMax: {
          mean: 3,
          p10: -2.9,
          p90: 8.8,
          record: 13.4,
          recordYear: 2000
        },
        temperatureMin: {
          mean: -2.2,
          p10: -9.6,
          p90: 3.1,
          record: -17,
          recordYear: 2001
        },
        temperatureMean: {
          mean: 0.5,
          p10: -5.6,
          p90: 5.8
        },
        precipitation: {
          mean: 1.4,
          p90: 4.5,
          wetShare: 0.33,
          record: 11,
          recordYear: 1997
        },
        snowfall: {
          mean: 0.5,
          record: 6,
          recordYear: 2010
        }
      }
    },
    {
      date: '2026-12-14',
      forecast: false,
      actual: {
        temperatureMax: 1.1,
        temperatureMin: -7.2,
        temperatureMean: -1.8,
        precipitation: 1.4,
        snowfall: 0
      },
      normal: {
        temperatureMax: {
          mean: 2.9,
          p10: -3.3,
          p90: 8.7,
          record: 10.9,
          recordYear: 2000
        },
        temperatureMin: {
          mean: -2.4,
          p10: -10.3,
          p90: 2.9,
          record: -13.1,
          recordYear: 2001
        },
        temperatureMean: {
          mean: 0.4,
          p10: -6,
          p90: 5.6
        },
        precipitation: {
          mean: 1.3,
          p90: 4.5,
          wetShare: 0.34,
          record: 9.5,
          recordYear: 1994
        },
        snowfall: {
          mean: 0.5,
          record: 5.5,
          recordYear: 1997
        }
      }
    },
    {
      date: '2026-12-15',
      forecast: false,
      actual: {
        temperatureMax: 2.8,
        temperatureMin: -9.7,
        temperatureMean: -3.2,
        precipitation: 0.4,
        snowfall: 0
      },
      normal: {
        temperatureMax: {
          mean: 2.8,
          p10: -3.4,
          p90: 8.8,
          record: 10.8,
          recordYear: 2019
        },
        temperatureMin: {
          mean: -2.5,
          p10: -10.5,
          p90: 2.9,
          record: -12.7,
          recordYear: 2010
        },
        temperatureMean: {
          mean: 0.3,
          p10: -6.1,
          p90: 5.6
        },
        precipitation: {
          mean: 1.3,
          p90: 4.5,
          wetShare: 0.34,
          record: 4.5,
          recordYear: 2003
        },
        snowfall: {
          mean: 0.5,
          record: 2.5,
          recordYear: 2003
        }
      }
    },
    {
      date: '2026-12-16',
      forecast: false,
      actual: {
        temperatureMax: 4.4,
        temperatureMin: -0.7,
        temperatureMean: 2.6,
        precipitation: 0.6,
        snowfall: 0
      },
      normal: {
        temperatureMax: {
          mean: 2.8,
          p10: -3.3,
          p90: 8.8,
          record: 9.5,
          recordYear: 2019
        },
        temperatureMin: {
          mean: -2.6,
          p10: -11,
          p90: 3.1,
          record: -18,
          recordYear: 2010
        },
        temperatureMean: {
          mean: 0.2,
          p10: -6.1,
          p90: 5.5
        },
        precipitation: {
          mean: 1.4,
          p90: 4.5,
          wetShare: 0.35,
          record: 9.2,
          recordYear: 2005
        },
        snowfall: {
          mean: 0.5,
          record: 3.9,
          recordYear: 2005
        }
      }
    },
    {
      date: '2026-12-17',
      forecast: false,
      actual: {
        temperatureMax: 1.5,
        temperatureMin: -2.5,
        temperatureMean: -0.6,
        precipitation: 0,
        snowfall: 0
      },
      normal: {
        temperatureMax: {
          mean: 2.8,
          p10: -3.3,
          p90: 8.8,
          record: 8.8,
          recordYear: 2008
        },
        temperatureMin: {
          mean: -2.6,
          p10: -11.1,
          p90: 3.1,
          record: -19.6,
          recordYear: 2010
        },
        temperatureMean: {
          mean: 0.2,
          p10: -6.3,
          p90: 5.5
        },
        precipitation: {
          mean: 1.4,
          p90: 4.7,
          wetShare: 0.35,
          record: 5,
          recordYear: 2014
        },
        snowfall: {
          mean: 0.5,
          record: 2.7,
          recordYear: 1994
        }
      }
    },
    {
      date: '2026-12-18',
      forecast: false,
      actual: {
        temperatureMax: 5.6,
        temperatureMin: -1.4,
        temperatureMean: 0.8,
        precipitation: 0,
        snowfall: 0
      },
      normal: {
        temperatureMax: {
          mean: 2.8,
          p10: -3.3,
          p90: 9,
          record: 15.4,
          recordYear: 2019
        },
        temperatureMin: {
          mean: -2.6,
          p10: -11.1,
          p90: 3.1,
          record: -16.9,
          recordYear: 2010
        },
        temperatureMean: {
          mean: 0.2,
          p10: -6.6,
          p90: 5.9
        },
        precipitation: {
          mean: 1.5,
          p90: 4.9,
          wetShare: 0.36,
          record: 9.9,
          recordYear: 2008
        },
        snowfall: {
          mean: 0.5,
          record: 3.3,
          recordYear: 1991
        }
      }
    },
    {
      date: '2026-12-19',
      forecast: false,
      actual: {
        temperatureMax: 7,
        temperatureMin: 2.2,
        temperatureMean: 4.7,
        precipitation: 0.6,
        snowfall: 0
      },
      normal: {
        temperatureMax: {
          mean: 2.8,
          p10: -3.3,
          p90: 9,
          record: 11.7,
          recordYear: 2014
        },
        temperatureMin: {
          mean: -2.7,
          p10: -11.2,
          p90: 3.1,
          record: -13.9,
          recordYear: 2009
        },
        temperatureMean: {
          mean: 0.2,
          p10: -6.7,
          p90: 5.9
        },
        precipitation: {
          mean: 1.5,
          p90: 4.9,
          wetShare: 0.36,
          record: 17.6,
          recordYear: 2008
        },
        snowfall: {
          mean: 0.5,
          record: 8.8,
          recordYear: 2008
        }
      }
    },
    {
      date: '2026-12-20',
      forecast: true,
      actual: {
        temperatureMax: 8.4,
        temperatureMin: 1,
        temperatureMean: 4.4,
        precipitation: 0,
        snowfall: 0
      },
      normal: {
        temperatureMax: {
          mean: 2.7,
          p10: -3.4,
          p90: 8.7,
          record: 13.3,
          recordYear: 2019
        },
        temperatureMin: {
          mean: -2.8,
          p10: -11.1,
          p90: 3.1,
          record: -22,
          recordYear: 2009
        },
        temperatureMean: {
          mean: 0,
          p10: -6.7,
          p90: 5.7
        },
        precipitation: {
          mean: 1.4,
          p90: 4.7,
          wetShare: 0.35,
          record: 9.2,
          recordYear: 1993
        },
        snowfall: {
          mean: 0.5,
          record: 6.1,
          recordYear: 1996
        }
      }
    },
    {
      date: '2026-12-21',
      forecast: true,
      actual: {
        temperatureMax: 9.4,
        temperatureMin: 4.5,
        temperatureMean: 6.6,
        precipitation: 5.7,
        snowfall: 0
      },
      normal: {
        temperatureMax: {
          mean: 2.6,
          p10: -3.5,
          p90: 8.6,
          record: 13.4,
          recordYear: 2019
        },
        temperatureMin: {
          mean: -2.9,
          p10: -11.2,
          p90: 3.1,
          record: -20.5,
          recordYear: 2009
        },
        temperatureMean: {
          mean: 0,
          p10: -6.7,
          p90: 5.7
        },
        precipitation: {
          mean: 1.4,
          p90: 4.6,
          wetShare: 0.36,
          record: 10.8,
          recordYear: 1993
        },
        snowfall: {
          mean: 0.5,
          record: 3.7,
          recordYear: 1992
        }
      }
    },
    {
      date: '2026-12-22',
      forecast: true,
      actual: {
        temperatureMax: 5.1,
        temperatureMin: 3.4,
        temperatureMean: 4.3,
        precipitation: 4.1,
        snowfall: 0
      },
      normal: {
        temperatureMax: {
          mean: 2.5,
          p10: -3.7,
          p90: 8.6,
          record: 10.4,
          recordYear: 2015
        },
        temperatureMin: {
          mean: -3.1,
          p10: -11.2,
          p90: 3.1,
          record: -18.8,
          recordYear: 1996
        },
        temperatureMean: {
          mean: -0.1,
          p10: -6.7,
          p90: 5.7
        },
        precipitation: {
          mean: 1.4,
          p90: 4.5,
          wetShare: 0.36,
          record: 8.1,
          recordYear: 2018
        },
        snowfall: {
          mean: 0.5,
          record: 3.4,
          recordYear: 2005
        }
      }
    },
    {
      date: '2026-12-23',
      forecast: true,
      actual: {
        temperatureMax: 4.3,
        temperatureMin: 2.2,
        temperatureMean: 3.6,
        precipitation: 0.75,
        snowfall: 0
      },
      normal: {
        temperatureMax: {
          mean: 2.4,
          p10: -3.8,
          p90: 8.5,
          record: 14.3,
          recordYear: 2015
        },
        temperatureMin: {
          mean: -3.2,
          p10: -11.3,
          p90: 3.1,
          record: -16.4,
          recordYear: 1996
        },
        temperatureMean: {
          mean: -0.3,
          p10: -6.8,
          p90: 5.5
        },
        precipitation: {
          mean: 1.5,
          p90: 4.7,
          wetShare: 0.36,
          record: 18.5,
          recordYear: 2019
        },
        snowfall: {
          mean: 0.6,
          record: 1.6,
          recordYear: 2012
        }
      }
    },
    {
      date: '2026-12-24',
      forecast: true,
      actual: {
        temperatureMax: 4.3,
        temperatureMin: 1,
        temperatureMean: 2.6,
        precipitation: 2.5,
        snowfall: 0
      },
      normal: {
        temperatureMax: {
          mean: 2.4,
          p10: -3.5,
          p90: 8.5,
          record: 11.2,
          recordYear: 2013
        },
        temperatureMin: {
          mean: -3.3,
          p10: -11.5,
          p90: 3.1,
          record: -17.8,
          recordYear: 1999
        },
        temperatureMean: {
          mean: -0.3,
          p10: -6.7,
          p90: 5.5
        },
        precipitation: {
          mean: 1.5,
          p90: 4.8,
          wetShare: 0.35,
          record: 10.5,
          recordYear: 1995
        },
        snowfall: {
          mean: 0.6,
          record: 4.4,
          recordYear: 1995
        }
      }
    },
    {
      date: '2026-12-25',
      forecast: true,
      actual: {
        temperatureMax: 4.4,
        temperatureMin: 0.7,
        temperatureMean: 3.2,
        precipitation: 0.5,
        snowfall: 0
      },
      normal: {
        temperatureMax: {
          mean: 2.4,
          p10: -3.5,
          p90: 8.4,
          record: 12.4,
          recordYear: 2009
        },
        temperatureMin: {
          mean: -3.3,
          p10: -11.6,
          p90: 3.1,
          record: -16.3,
          recordYear: 1996
        },
        temperatureMean: {
          mean: -0.3,
          p10: -6.8,
          p90: 5.6
        },
        precipitation: {
          mean: 1.5,
          p90: 4.8,
          wetShare: 0.35,
          record: 8.2,
          recordYear: 2010
        },
        snowfall: {
          mean: 0.6,
          record: 3.5,
          recordYear: 2010
        }
      }
    },
    {
      date: '2026-12-26',
      forecast: true,
      actual: {
        temperatureMax: 7.6,
        temperatureMin: 0.7,
        temperatureMean: 4.9,
        precipitation: 1.7,
        snowfall: 0
      },
      normal: {
        temperatureMax: {
          mean: 2.3,
          p10: -3.8,
          p90: 8.3,
          record: 12.6,
          recordYear: 2015
        },
        temperatureMin: {
          mean: -3.4,
          p10: -11.9,
          p90: 3.1,
          record: -15.2,
          recordYear: 1996
        },
        temperatureMean: {
          mean: -0.5,
          p10: -6.9,
          p90: 5.5
        },
        precipitation: {
          mean: 1.5,
          p90: 4.9,
          wetShare: 0.35,
          record: 10,
          recordYear: 2000
        },
        snowfall: {
          mean: 0.6,
          record: 6.2,
          recordYear: 2000
        }
      }
    },
    {
      date: '2026-12-27',
      forecast: true,
      actual: {
        temperatureMax: 7.4,
        temperatureMin: 2.8,
        temperatureMean: 4.8,
        precipitation: 5.2,
        snowfall: 0
      },
      normal: {
        temperatureMax: {
          mean: 2.2,
          p10: -4.3,
          p90: 8.3,
          record: 11.1,
          recordYear: 2015
        },
        temperatureMin: {
          mean: -3.5,
          p10: -12.5,
          p90: 3.1,
          record: -23.5,
          recordYear: 1996
        },
        temperatureMean: {
          mean: -0.6,
          p10: -7.2,
          p90: 5.4
        },
        precipitation: {
          mean: 1.5,
          p90: 4.9,
          wetShare: 0.35,
          record: 10.1,
          recordYear: 1991
        },
        snowfall: {
          mean: 0.6,
          record: 6,
          recordYear: 1991
        }
      }
    }
  ],
  meta: {
    recentFetchedAt: '2026-12-20T14:00:00.000Z',
    stale: false
  }
}

/** A fresh copy of the Kraków answer, to change in a test. */
export function climateFixture(): ClimateResponse {
  return structuredClone(KRAKOW)
}
