// GENERATED from eval/dev/engine-baseline-nssc-1/{result,key}.json by `npm run engine:dev-baseline -- --module`. Do not edit.
import type { DevBaseline, KeyItem } from "./dev-baseline.js";

export const DEV_BASELINE: DevBaseline & Record<string, unknown> = {
 "rules": "engine-dev-baseline/1",
 "label": "DEVELOPMENT EVIDENCE: stored records of one run on a public teaching repository; structural analyzer tuned on it; no adjudication; not a capability measurement",
 "key_items": 8,
 "producers": {
  "structural": {
   "version": "1",
   "leads": 35,
   "investigations": 35,
   "by_class": [
    {
     "class": "access-control",
     "leads": 14
    },
    {
     "class": "unchecked-call",
     "leads": 11
    },
    {
     "class": "reentrancy",
     "leads": 5
    },
    {
     "class": "initializer",
     "leads": 3
    },
    {
     "class": "selfdestruct",
     "leads": 2
    }
   ],
   "key": [
    {
     "id": "K1",
     "location": true,
     "strict": true,
     "lead_classes": [
      "reentrancy"
     ],
     "near": []
    },
    {
     "id": "K2",
     "location": true,
     "strict": true,
     "lead_classes": [
      "reentrancy"
     ],
     "near": [
      "deposit"
     ]
    },
    {
     "id": "K3",
     "location": false,
     "strict": false,
     "lead_classes": [],
     "near": []
    },
    {
     "id": "K4",
     "location": true,
     "strict": true,
     "lead_classes": [
      "unchecked-call"
     ],
     "near": [
      "fallback",
      "sweepCommission"
     ]
    },
    {
     "id": "K5",
     "location": true,
     "strict": true,
     "lead_classes": [
      "access-control"
     ],
     "near": []
    },
    {
     "id": "K6",
     "location": true,
     "strict": true,
     "lead_classes": [
      "initializer"
     ],
     "near": [
      "initDaylimit",
      "initMultiowned"
     ]
    },
    {
     "id": "K7",
     "location": true,
     "strict": true,
     "lead_classes": [
      "access-control"
     ],
     "near": []
    },
    {
     "id": "K8",
     "location": true,
     "strict": true,
     "lead_classes": [
      "access-control"
     ],
     "near": []
    }
   ],
   "matched_location": [
    "K1",
    "K2",
    "K4",
    "K5",
    "K6",
    "K7",
    "K8"
   ],
   "matched_strict": [
    "K1",
    "K2",
    "K4",
    "K5",
    "K6",
    "K7",
    "K8"
   ],
   "missed": [
    "K3"
   ],
   "only_this_producer": [
    "K5",
    "K6",
    "K7",
    "K8"
   ],
   "leads_on_no_key_item": 28,
   "precision": "NOT MEASURED"
  },
  "slither": {
   "version": "0.11.3",
   "leads": 58,
   "investigations": 54,
   "by_class": [
    {
     "class": "reentrancy",
     "leads": 28
    },
    {
     "class": "unchecked-call",
     "leads": 8
    },
    {
     "class": "missing-zero-check",
     "leads": 7
    },
    {
     "class": "strict-equality",
     "leads": 7
    },
    {
     "class": "access-control",
     "leads": 3
    },
    {
     "class": "divide-before-multiply",
     "leads": 2
    },
    {
     "class": "locked-ether",
     "leads": 1
    },
    {
     "class": "selfdestruct",
     "leads": 1
    },
    {
     "class": "uninitialized-state",
     "leads": 1
    }
   ],
   "key": [
    {
     "id": "K1",
     "location": true,
     "strict": true,
     "lead_classes": [
      "reentrancy"
     ],
     "near": [
      "withdrawBalance_fixed_2"
     ]
    },
    {
     "id": "K2",
     "location": true,
     "strict": true,
     "lead_classes": [
      "reentrancy",
      "strict-equality"
     ],
     "near": [
      "byzantineCloseChannel",
      "consensusCloseChannel",
      "createChannel",
      "deposit",
      "joinChannel"
     ]
    },
    {
     "id": "K3",
     "location": false,
     "strict": false,
     "lead_classes": [],
     "near": []
    },
    {
     "id": "K4",
     "location": true,
     "strict": true,
     "lead_classes": [
      "divide-before-multiply",
      "reentrancy",
      "unchecked-call"
     ],
     "near": [
      "sweepCommission"
     ]
    },
    {
     "id": "K5",
     "location": false,
     "strict": false,
     "lead_classes": [],
     "near": []
    },
    {
     "id": "K6",
     "location": false,
     "strict": false,
     "lead_classes": [],
     "near": []
    },
    {
     "id": "K7",
     "location": false,
     "strict": false,
     "lead_classes": [],
     "near": []
    },
    {
     "id": "K8",
     "location": false,
     "strict": false,
     "lead_classes": [],
     "near": []
    }
   ],
   "matched_location": [
    "K1",
    "K2",
    "K4"
   ],
   "matched_strict": [
    "K1",
    "K2",
    "K4"
   ],
   "missed": [
    "K3",
    "K5",
    "K6",
    "K7",
    "K8"
   ],
   "only_this_producer": [],
   "leads_on_no_key_item": 50,
   "precision": "NOT MEASURED"
  }
 },
 "union": {
  "matched_location": [
   "K1",
   "K2",
   "K4",
   "K5",
   "K6",
   "K7",
   "K8"
  ],
  "matched_strict": [
   "K1",
   "K2",
   "K4",
   "K5",
   "K6",
   "K7",
   "K8"
  ],
  "by_both": [
   "K1",
   "K2",
   "K4"
  ],
  "by_neither": [
   "K3"
  ],
  "stronger_single": {
   "producer": "structural",
   "matched_strict": 7
  },
  "note": "descriptive only: eight items from one tuned repository support no claim that a combination is better"
 },
 "executors": {
  "challenge": {
   "attempts": 93,
   "supports": 8,
   "weakens": 1,
   "abstained": 84,
   "abstained_by_cause": [
    {
     "cause": "validator abstained",
     "count": 66
    },
    {
     "cause": "no validator for this class",
     "count": 18
    }
   ],
   "by_class": [
    {
     "class": "access-control",
     "attempts": 17,
     "supports": 4,
     "weakens": 0,
     "abstained": 13
    },
    {
     "class": "divide-before-multiply",
     "attempts": 2,
     "supports": 0,
     "weakens": 0,
     "abstained": 2
    },
    {
     "class": "initializer",
     "attempts": 3,
     "supports": 0,
     "weakens": 0,
     "abstained": 3
    },
    {
     "class": "locked-ether",
     "attempts": 1,
     "supports": 0,
     "weakens": 0,
     "abstained": 1
    },
    {
     "class": "missing-zero-check",
     "attempts": 7,
     "supports": 0,
     "weakens": 0,
     "abstained": 7
    },
    {
     "class": "reentrancy",
     "attempts": 33,
     "supports": 2,
     "weakens": 1,
     "abstained": 30
    },
    {
     "class": "selfdestruct",
     "attempts": 3,
     "supports": 1,
     "weakens": 0,
     "abstained": 2
    },
    {
     "class": "strict-equality",
     "attempts": 7,
     "supports": 0,
     "weakens": 0,
     "abstained": 7
    },
    {
     "class": "unchecked-call",
     "attempts": 19,
     "supports": 1,
     "weakens": 0,
     "abstained": 18
    },
    {
     "class": "uninitialized-state",
     "attempts": 1,
     "supports": 0,
     "weakens": 0,
     "abstained": 1
    }
   ],
   "key_items_supported": [
    "K1",
    "K5",
    "K7",
    "K8"
   ],
   "key_items_weakened": [],
   "key_items_attempted": [
    "K1",
    "K2",
    "K4",
    "K5",
    "K6",
    "K7",
    "K8"
   ]
  },
  "foundry": {
   "attempts": 36,
   "supports": 2,
   "weakens": 1,
   "abstained": 33,
   "abstained_by_cause": [
    {
     "cause": "unsupported_by_model",
     "count": 21
    },
    {
     "cause": "input_invalid",
     "count": 8
    },
    {
     "cause": "old_solidity_not_compiled",
     "count": 4
    }
   ],
   "by_class": [
    {
     "class": "access-control",
     "attempts": 17,
     "supports": 0,
     "weakens": 1,
     "abstained": 16
    },
    {
     "class": "unchecked-call",
     "attempts": 19,
     "supports": 2,
     "weakens": 0,
     "abstained": 17
    }
   ],
   "key_items_supported": [],
   "key_items_weakened": [],
   "key_items_attempted": [
    "K4",
    "K5",
    "K7",
    "K8"
   ]
  }
 },
 "not_measured": [
  "precision and false-discovery proportion (leads on no key item are not adjudicated)",
  "strict recall as the Sentinel plan defines it (held-out sets only)",
  "APEX, Weirdness and Claude specialists (no comparable records in this run)",
  "any reliability score (eight items, one repository)"
 ],
 "repository": "crytic/not-so-smart-contracts",
 "commit": "020dbdbde3e0c2e8de5f3944e7455e438b0995d5",
 "rules_file": {
  "path": "eval/dev/engine-baseline-nssc-1/RULES.md",
  "sha256": "788aa25507dc4c0bb5c61ee0f37f304b712bb6e61ac1dc28b15a7849ad4aacb8"
 },
 "key_file": {
  "path": "eval/dev/engine-baseline-nssc-1/key.json",
  "sha256": "a40b18177cdb029a2f36a7d88e028955a99bf8af4870b1541bbc8c807dcb2a21"
 },
 "inputs": [
  {
   "path": "docs/research-runs/local-real-run-3/investigations.json",
   "sha256": "3cb34b51b87e453659304cd646f9d43d38015229e18f4b70609b183fd7cf1b1f"
  },
  {
   "path": "docs/research-runs/local-real-run-3/hypotheses.json",
   "sha256": "f207049a29efee26b9a8ca2f4e52ec58c5add9f5ccdd72c389e91b6c01abf142"
  },
  {
   "path": "docs/research-runs/local-real-run-3/reproduction.json",
   "sha256": "94b5ffb2e34928e00be654d6081da1c56b915177cdf7cd00909c1636339942ce"
  },
  {
   "path": "docs/research-runs/local-real-run-3/records.json",
   "sha256": "41efa61dc1a3a5c5b0f3caebd917a6fd7922bd11cfb85e068781d73d18f9c302"
  }
 ],
 "time": {
  "steps": [
   {
    "step": "acquire_repository",
    "status": "succeeded",
    "seconds": 0.4
   },
   {
    "step": "analyze_structure",
    "status": "succeeded",
    "seconds": 0.5
   },
   {
    "step": "slither_scan",
    "status": "succeeded",
    "seconds": 28.7
   },
   {
    "step": "challenge_leads",
    "status": "succeeded",
    "seconds": 0.3
   },
   {
    "step": "build_dossier",
    "status": "succeeded",
    "seconds": 0
   },
   {
    "step": "apex_shadow",
    "status": "succeeded",
    "seconds": 2
   }
  ],
  "template_author_seconds": 3.5,
  "template_validate_seconds": 7.4
 },
 "ai_cost_usd": 0,
 "ai_cost_basis": "the run's disclosure: no AI call"
};

export const DEV_BASELINE_KEY: KeyItem[] = [
 {
  "id": "K1",
  "file": "reentrancy/Reentrancy.sol",
  "contract": "Reentrance",
  "function": "withdrawBalance",
  "class": "reentrancy",
  "accepted_classes": [
   "reentrancy"
  ]
 },
 {
  "id": "K2",
  "file": "reentrancy/SpankChain_source_code/SpankChain_Payment.sol",
  "contract": "LedgerChannel",
  "function": "LCOpenTimeout",
  "class": "reentrancy",
  "accepted_classes": [
   "reentrancy"
  ]
 },
 {
  "id": "K3",
  "file": "reentrancy/DAO_source_code/DAO.sol",
  "contract": "DAO",
  "function": "splitDAO",
  "class": "reentrancy",
  "accepted_classes": [
   "reentrancy"
  ]
 },
 {
  "id": "K4",
  "file": "unchecked_external_call/KotET_source_code/KingOfTheEtherThrone.sol",
  "contract": "KingOfTheEtherThrone",
  "function": "claimThrone",
  "class": "unchecked-call",
  "accepted_classes": [
   "unchecked-call"
  ]
 },
 {
  "id": "K5",
  "file": "unprotected_function/Unprotected.sol",
  "contract": "Unprotected",
  "function": "changeOwner",
  "class": "access-control",
  "accepted_classes": [
   "access-control"
  ]
 },
 {
  "id": "K6",
  "file": "unprotected_function/WalletLibrary_source_code/WalletLibrary.sol",
  "contract": "WalletLibrary",
  "function": "initWallet",
  "class": "initializer",
  "accepted_classes": [
   "initializer",
   "access-control"
  ]
 },
 {
  "id": "K7",
  "file": "wrong_constructor_name/Rubixi_source_code/Rubixi.sol",
  "contract": "Rubixi",
  "function": "DynamicPyramid",
  "class": "access-control",
  "accepted_classes": [
   "access-control",
   "initializer"
  ]
 },
 {
  "id": "K8",
  "file": "wrong_constructor_name/incorrect_constructor.sol",
  "contract": "Missing",
  "function": "IamMissing",
  "class": "access-control",
  "accepted_classes": [
   "access-control",
   "initializer"
  ]
 }
];
