// GENERATED from eval/brief/P1-scoreboard/scoreboard.json (byte-identical to claude/brief-p1 commit 99e82c5). Do not edit by hand:
// the test scoreboard.test.ts checks that this module and the committed file agree, byte for byte through the sha256.
// The Phase 1 scoreboard, graded on dev only (no held-out data), served by GET /v1/engine/scoreboard.
export const SCOREBOARD_META = {
  path: "eval/brief/P1-scoreboard/scoreboard.json",
  sha256: "4bf576fb0728ee4d2a685484b6aa5523d9e9cfe76847e82469bd4898e5efe5ff",
  commit: "99e82c5040e31b02364e5f28375a342370fdf319",
  generated_at: "2026-12-05T01:58:40Z",
  q004_index_sha256: "2fc9e3f3c8be8a804f72e28eb3fc1b6e65179a045f0b34d24e0405ec35b6d945",
} as const;
export const SCOREBOARD = {
 "schema": "agentsmith-phase1-scoreboard/1",
 "inputs": {
  "library": {
   "cells_sha256": "f1375320674e02a5fe7d86c74e9d83d574c7fe3a3c371b48bffb10c2481aa87e",
   "entries_sha256": "9b1b8d921edf13cbacc9ad1f4b307fe30807b660b74e83175c4e4f55261377e9",
   "cells": 815
  },
  "mutation": {
   "cells_sha256": "380bc66c6394517c8d39d889a8cedbd2a712d0cb5ea47037031d525da70c4179",
   "entries_sha256": "cb6914747b2ef7004d35e03287bd52c1aab53d24ccf46c45b7dc4559f78b01f1",
   "cells": 1320
  },
  "real": {
   "cells_sha256": "7abf382c97e85dab13c8c8343d6eb80553f5a775ddde8451cdd65b8d6055ecd7",
   "entries_sha256": "3f27654d24f4325f6c97b7adbab688ee46cc25eced548ed3fd7bbaec84bcf2bc",
   "cells": 310
  }
 },
 "metrics": {
  "1_confirmed_historical_vulns_detected": {
   "n": 31,
   "at_location": 4,
   "strict_class": 4,
   "broadened_class": 0,
   "file_level": 6,
   "location_note": "real pairs: function-level (labelled function); no exact-line label exists for them"
  },
  "2_still_missed": {
   "n": 31,
   "missed": 27,
   "by_reason": {
    "did_not_run": 0,
    "file_level_only": 2,
    "unmapped_detector_fired": 2,
    "flagged_without_class": 6,
    "no_capability": 17
   }
  },
  "3_false_positives_on_fixed": {
   "real": {
    "structural": {
     "analysed": 31,
     "flagged": 4,
     "rate": 0.12903225806451613,
     "kind": "claimed-class",
     "given_detected": {
      "analysed": 6,
      "flagged": 4,
      "rate": 0.6666666666666666
     }
    },
    "slither": {
     "analysed": 1,
     "flagged": 0,
     "rate": 0,
     "kind": "claimed-class",
     "given_detected": {
      "analysed": 0,
      "flagged": 0,
      "rate": null
     }
    },
    "weirdness": {
     "analysed": 31,
     "flagged": 9,
     "rate": 0.2903225806451613,
     "kind": "any-flag",
     "given_detected": {
      "analysed": 9,
      "flagged": 9,
      "rate": 1
     }
    },
    "apex": {
     "analysed": 7,
     "flagged": 0,
     "rate": 0,
     "kind": "any-flag",
     "given_detected": {
      "analysed": 0,
      "flagged": 0,
      "rate": null
     }
    },
    "foundry": {
     "analysed": 0,
     "flagged": 0,
     "rate": null,
     "kind": "template-supports",
     "given_detected": {
      "analysed": 0,
      "flagged": 0,
      "rate": null
     }
    }
   },
   "mutation": {
    "structural": {
     "analysed": 132,
     "flagged": 3,
     "rate": 0.022727272727272728,
     "kind": "claimed-class",
     "given_detected": {
      "analysed": 102,
      "flagged": 3,
      "rate": 0.029411764705882353
     }
    },
    "slither": {
     "analysed": 129,
     "flagged": 56,
     "rate": 0.43410852713178294,
     "kind": "claimed-class",
     "given_detected": {
      "analysed": 105,
      "flagged": 56,
      "rate": 0.5333333333333333
     }
    },
    "weirdness": {
     "analysed": 132,
     "flagged": 35,
     "rate": 0.26515151515151514,
     "kind": "any-flag",
     "given_detected": {
      "analysed": 34,
      "flagged": 32,
      "rate": 0.9411764705882353
     }
    },
    "apex": {
     "analysed": 128,
     "flagged": 6,
     "rate": 0.046875,
     "kind": "any-flag",
     "given_detected": {
      "analysed": 10,
      "flagged": 4,
      "rate": 0.4
     }
    },
    "foundry": {
     "analysed": 17,
     "flagged": 1,
     "rate": 0.058823529411764705,
     "kind": "template-supports",
     "given_detected": {
      "analysed": 1,
      "flagged": 1,
      "rate": 1
     }
    }
   }
  },
  "4_vulns_reproduced": {
   "real": {
    "n_vulnerable": 31,
    "n_foundry_ran": 0,
    "reproduced": 0,
    "fixed_twin_also_supports": 0
   },
   "library": {
    "n_vulnerable": 153,
    "n_foundry_ran": 19,
    "reproduced": 1,
    "fixed_twin_also_supports": 0
   },
   "mutation_synthetic": {
    "n_vulnerable": 132,
    "n_foundry_ran": 17,
    "reproduced": 0,
    "fixed_twin_also_supports": 1
   }
  },
  "5_improvements_independently_verified": {
   "n": 6,
   "graded": 5,
   "sentinel_confirmed_on_heldout_with_fixed_controls": 0,
   "grok_verified": 0,
   "tsk_merged": 0
  },
  "6_previously_missed_now_detected": {
   "apex": {
    "comparable": 276,
    "now_detected": []
   },
   "foundry": {
    "comparable": 36,
    "now_detected": []
   },
   "slither": {
    "comparable": 276,
    "now_detected": []
   },
   "structural": {
    "comparable": 316,
    "now_detected": []
   },
   "weirdness": {
    "comparable": 316,
    "now_detected": []
   }
  }
 },
 "engines": {
  "structural": {
   "library": {
    "cells": 163,
    "ran": 163,
    "reach": 1,
    "abstains": {},
    "recall": {
     "detected": 99,
     "vulnerable_ran": 153,
     "vulnerable_all": 153
    },
    "false_alarms": {
     "flagged": 0,
     "fixed_ran": 10,
     "ci95": [
      0,
      0.2775401687666165
     ]
    }
   },
   "mutation": {
    "cells": 264,
    "ran": 264,
    "reach": 1,
    "abstains": {},
    "recall": {
     "detected": 102,
     "vulnerable_ran": 132,
     "vulnerable_all": 132
    },
    "false_alarms": {
     "flagged": 3,
     "fixed_ran": 132,
     "ci95": [
      0.007758843642427892,
      0.06469024411861142
     ]
    }
   },
   "real": {
    "cells": 62,
    "ran": 62,
    "reach": 1,
    "abstains": {},
    "recall": {
     "detected": 6,
     "vulnerable_ran": 31,
     "vulnerable_all": 31
    },
    "false_alarms": {
     "flagged": 4,
     "fixed_ran": 31,
     "ci95": [
      0.05134201164644764,
      0.28852756954385356
     ]
    }
   }
  },
  "slither": {
   "library": {
    "cells": 163,
    "ran": 155,
    "reach": 0.950920245398773,
    "abstains": {
     "abstained:compile_failed": 8
    },
    "recall": {
     "detected": 94,
     "vulnerable_ran": 145,
     "vulnerable_all": 153
    },
    "false_alarms": {
     "flagged": 0,
     "fixed_ran": 10,
     "ci95": [
      0,
      0.2775401687666165
     ]
    }
   },
   "mutation": {
    "cells": 264,
    "ran": 258,
    "reach": 0.9772727272727273,
    "abstains": {
     "abstained:compile_failed": 6
    },
    "recall": {
     "detected": 105,
     "vulnerable_ran": 129,
     "vulnerable_all": 132
    },
    "false_alarms": {
     "flagged": 56,
     "fixed_ran": 129,
     "ci95": [
      0.35170661678587767,
      0.5203214226234639
     ]
    }
   },
   "real": {
    "cells": 62,
    "ran": 3,
    "reach": 0.04838709677419355,
    "abstains": {
     "abstained:compile_failed": 59
    },
    "recall": {
     "detected": 0,
     "vulnerable_ran": 2,
     "vulnerable_all": 31
    },
    "false_alarms": {
     "flagged": 0,
     "fixed_ran": 1,
     "ci95": [
      0,
      0.7934567085261071
     ]
    }
   }
  },
  "weirdness": {
   "library": {
    "cells": 163,
    "ran": 163,
    "reach": 1,
    "abstains": {},
    "recall": {
     "detected": 44,
     "vulnerable_ran": 153,
     "vulnerable_all": 153
    },
    "false_alarms": {
     "flagged": 1,
     "fixed_ran": 10,
     "ci95": [
      0.01787574951572113,
      0.4041563854975721
     ]
    }
   },
   "mutation": {
    "cells": 264,
    "ran": 264,
    "reach": 1,
    "abstains": {},
    "recall": {
     "detected": 34,
     "vulnerable_ran": 132,
     "vulnerable_all": 132
    },
    "false_alarms": {
     "flagged": 35,
     "fixed_ran": 132,
     "ci95": [
      0.1972654554354699,
      0.34632060362154937
     ]
    }
   },
   "real": {
    "cells": 62,
    "ran": 62,
    "reach": 1,
    "abstains": {},
    "recall": {
     "detected": 9,
     "vulnerable_ran": 31,
     "vulnerable_all": 31
    },
    "false_alarms": {
     "flagged": 9,
     "fixed_ran": 31,
     "ci95": [
      0.16095620718432874,
      0.4659265995754067
     ]
    }
   }
  },
  "apex": {
   "library": {
    "cells": 163,
    "ran": 150,
    "reach": 0.9202453987730062,
    "abstains": {
     "abstained:abstained_at_deployment": 11,
     "abstained:no_entry_points": 2
    },
    "recall": {
     "detected": 15,
     "vulnerable_ran": 141,
     "vulnerable_all": 153
    },
    "false_alarms": {
     "flagged": 4,
     "fixed_ran": 9,
     "ci95": [
      0.188775429471914,
      0.7333526542559703
     ]
    }
   },
   "mutation": {
    "cells": 264,
    "ran": 256,
    "reach": 0.9696969696969697,
    "abstains": {
     "abstained:abstained_at_deployment": 8
    },
    "recall": {
     "detected": 10,
     "vulnerable_ran": 128,
     "vulnerable_all": 132
    },
    "false_alarms": {
     "flagged": 6,
     "fixed_ran": 128,
     "ci95": [
      0.02165754889327991,
      0.0984987598893805
     ]
    }
   },
   "real": {
    "cells": 62,
    "ran": 14,
    "reach": 0.22580645161290322,
    "abstains": {
     "abstained:abstained_at_deployment": 32,
     "abstained:no_deployable_contract": 16
    },
    "recall": {
     "detected": 0,
     "vulnerable_ran": 7,
     "vulnerable_all": 31
    },
    "false_alarms": {
     "flagged": 0,
     "fixed_ran": 7,
     "ci95": [
      0,
      0.35433884297520657
     ]
    }
   }
  },
  "foundry": {
   "library": {
    "cells": 163,
    "ran": 19,
    "reach": 0.1165644171779141,
    "abstains": {
     "abstained:input_invalid": 1,
     "abstained:old_solidity_not_compiled": 2,
     "abstained:unsupported_by_model": 77,
     "not_applicable:-": 64
    },
    "recall": {
     "detected": 1,
     "vulnerable_ran": 19,
     "vulnerable_all": 153
    },
    "false_alarms": {
     "flagged": 0,
     "fixed_ran": 0,
     "ci95": null
    }
   },
   "mutation": {
    "cells": 264,
    "ran": 34,
    "reach": 0.12878787878787878,
    "abstains": {
     "abstained:input_invalid": 2,
     "abstained:unsupported_by_model": 106,
     "not_applicable:-": 122
    },
    "recall": {
     "detected": 1,
     "vulnerable_ran": 17,
     "vulnerable_all": 132
    },
    "false_alarms": {
     "flagged": 1,
     "fixed_ran": 17,
     "ci95": [
      0.010460130645164236,
      0.26982545203562797
     ]
    }
   },
   "real": {
    "cells": 62,
    "ran": 0,
    "reach": 0,
    "abstains": {
     "abstained:old_solidity_not_compiled": 20,
     "not_applicable:-": 42
    },
    "recall": {
     "detected": 0,
     "vulnerable_ran": 0,
     "vulnerable_all": 31
    },
    "false_alarms": {
     "flagged": 0,
     "fixed_ran": 0,
     "ci95": null
    }
   }
  }
 },
 "n11_location_library": {
  "labelled": 143,
  "structural": {
   "scored": 143,
   "line_loose": 90,
   "line_strict": 87,
   "file": 91
  },
  "slither": {
   "scored": 135,
   "line_loose": 87,
   "line_strict": 87,
   "file": 87
  },
  "union": {
   "scored": 143,
   "line_loose": 101,
   "line_strict": 99,
   "file": 102
  }
 },
 "secondary": {
  "dataset_labelled_unconfirmed_library": {
   "detected": {
    "n": 143,
    "at_location": 101,
    "strict_class": 98,
    "broadened_class": 3,
    "file_level": 102
   },
   "still_missed": {
    "n": 143,
    "missed": 42,
    "by_reason": {
     "did_not_run": 0,
     "file_level_only": 1,
     "unmapped_detector_fired": 39,
     "flagged_without_class": 1,
     "no_capability": 1
    }
   }
  }
 },
 "unmeasured_engines": [
  {
   "engine": "challenge",
   "status": "unmeasured",
   "note": "routed by the Brain; no calibration cell exists, so no figure (not zero)"
  },
  {
   "engine": "claude",
   "status": "unmeasured",
   "note": "routed by the Brain; no calibration cell exists, so no figure (not zero)"
  }
 ]
} as const;
