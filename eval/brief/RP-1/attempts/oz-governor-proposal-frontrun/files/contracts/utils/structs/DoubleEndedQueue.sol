// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;
library DoubleEndedQueue {
    struct Bytes32Deque {
        int128 _begin;
        int128 _end;
        mapping(int128 => bytes32) _data;
    }
    function pushBack(Bytes32Deque storage deque, bytes32 value) internal {
        int128 backIndex = deque._end;
        deque._data[backIndex] = value;
        deque._end = backIndex + 1;
    }
    function popFront(Bytes32Deque storage deque) internal returns (bytes32 value) {
        require(deque._end > deque._begin, "DoubleEndedQueue: empty");
        int128 frontIndex = deque._begin;
        value = deque._data[frontIndex];
        delete deque._data[frontIndex];
        deque._begin = frontIndex + 1;
    }
    function clear(Bytes32Deque storage deque) internal {
        deque._begin = 0;
        deque._end = 0;
    }
    function empty(Bytes32Deque storage deque) internal view returns (bool) {
        return deque._end <= deque._begin;
    }
}
