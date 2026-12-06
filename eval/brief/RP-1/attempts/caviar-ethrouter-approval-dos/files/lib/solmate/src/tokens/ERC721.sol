// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

abstract contract ERC721TokenReceiver {
    function onERC721Received(address, address, uint256, bytes calldata) external virtual returns (bytes4) {
        return ERC721TokenReceiver.onERC721Received.selector;
    }
}

/// Minimal solmate-style ERC721 stub.
contract ERC721 {
    mapping(uint256 => address) internal _ownerOf;
    mapping(address => uint256) internal _balanceOf;
    mapping(uint256 => address) public getApproved;
    mapping(address => mapping(address => bool)) public isApprovedForAll;

    function ownerOf(uint256 id) public view returns (address o) {
        o = _ownerOf[id];
        require(o != address(0), "NOT_MINTED");
    }

    function balanceOf(address a) public view returns (uint256) {
        return _balanceOf[a];
    }

    function approve(address spender, uint256 id) public virtual {
        address o = _ownerOf[id];
        require(msg.sender == o || isApprovedForAll[o][msg.sender], "NOT_AUTHORIZED");
        getApproved[id] = spender;
    }

    function setApprovalForAll(address operator, bool approved) public virtual {
        isApprovedForAll[msg.sender][operator] = approved;
    }

    function transferFrom(address from, address to, uint256 id) public virtual {
        require(from == _ownerOf[id], "WRONG_FROM");
        require(to != address(0), "INVALID_RECIPIENT");
        require(
            msg.sender == from || isApprovedForAll[from][msg.sender] || msg.sender == getApproved[id], "NOT_AUTHORIZED"
        );
        _balanceOf[from]--;
        _balanceOf[to]++;
        _ownerOf[id] = to;
        delete getApproved[id];
    }

    function safeTransferFrom(address from, address to, uint256 id) public virtual {
        transferFrom(from, to, id);
    }

    function _mint(address to, uint256 id) internal {
        require(_ownerOf[id] == address(0), "ALREADY_MINTED");
        _balanceOf[to]++;
        _ownerOf[id] = to;
    }
}

/// An ERC721 that refuses to re-grant an operator approval that is already granted
/// (behaviour seen in some deployed collections).
contract StrictApprovalNFT is ERC721 {
    function mint(address to, uint256 id) external {
        _mint(to, id);
    }

    function setApprovalForAll(address operator, bool approved) public override {
        require(isApprovedForAll[msg.sender][operator] != approved, "APPROVAL_UNCHANGED");
        isApprovedForAll[msg.sender][operator] = approved;
    }
}
