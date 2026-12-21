// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ERC1155} from "@openzeppelin/contracts/token/ERC1155/ERC1155.sol";
import {ERC2981} from "@openzeppelin/contracts/token/common/ERC2981.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";

/// @title Rubiy Gallery — one contract per gallery hall of rubiy.de, one token id per artwork.
/// @notice Every buyer of a Rubiy print may claim one edition of the artwork for free (the claimer pays the gas).
///         At most 10,000 editions exist per artwork. Resale royalty: 10 % (ERC-2981), fixed forever.
contract RubiyGallery is ERC1155, ERC2981, Ownable, EIP712 {
    uint256 public constant MAX_SUPPLY = 10_000;
    uint96 public constant ROYALTY_BPS = 1_000;
    bytes32 public constant CLAIM_TYPEHASH = keccak256("Claim(address to,uint256 id,bytes32 order,uint256 deadline)");

    string public name;
    string public symbol;
    string private _base;
    string private _contract;
    address public signer;

    mapping(uint256 id => uint256) public totalSupply;
    mapping(bytes32 order => bool) public claimed;

    event Claimed(address indexed to, uint256 indexed id, bytes32 indexed order);
    event SignerChanged(address signer);
    event RoyaltyReceiverChanged(address receiver);
    event BaseURIChanged(string base, string contractURI);

    error ZeroAddress();
    error Expired();
    error AlreadyClaimed();
    error BadSignature();
    error SoldOut();
    error BadToken();

    constructor(string memory name_, string memory symbol_, string memory base_, string memory contract_, address signer_, address owner_)
        ERC1155("")
        Ownable(owner_)
        EIP712("Rubiy Gallery", "1")
    {
        if (signer_ == address(0)) revert ZeroAddress();
        name = name_;
        symbol = symbol_;
        _base = base_;
        _contract = contract_;
        signer = signer_;
        _setDefaultRoyalty(owner_, ROYALTY_BPS);
    }

    /// @notice Mint one edition of `id` to `to` with a voucher signed by the shop after a paid order.
    function claim(address to, uint256 id, bytes32 order, uint256 deadline, bytes calldata signature) external {
        if (block.timestamp > deadline) revert Expired();
        if (id == 0) revert BadToken();
        if (claimed[order]) revert AlreadyClaimed();
        bytes32 digest = _hashTypedDataV4(keccak256(abi.encode(CLAIM_TYPEHASH, to, id, order, deadline)));
        if (ECDSA.recover(digest, signature) != signer) revert BadSignature();
        if (totalSupply[id] >= MAX_SUPPLY) revert SoldOut();
        claimed[order] = true;
        unchecked {
            totalSupply[id] += 1;
        }
        _mint(to, id, 1, "");
        emit Claimed(to, id, order);
    }

    function uri(uint256 id) public view override returns (string memory) {
        return string.concat(_base, Strings.toString(id), ".json");
    }

    function contractURI() external view returns (string memory) {
        return _contract;
    }

    function setSigner(address signer_) external onlyOwner {
        if (signer_ == address(0)) revert ZeroAddress();
        signer = signer_;
        emit SignerChanged(signer_);
    }

    /// @notice Changes who receives the royalty. The rate stays 10 %.
    function setRoyaltyReceiver(address receiver) external onlyOwner {
        if (receiver == address(0)) revert ZeroAddress();
        _setDefaultRoyalty(receiver, ROYALTY_BPS);
        emit RoyaltyReceiverChanged(receiver);
    }

    function setURIs(string calldata base_, string calldata contract_) external onlyOwner {
        _base = base_;
        _contract = contract_;
        emit BaseURIChanged(base_, contract_);
    }

    function supportsInterface(bytes4 interfaceId) public view override(ERC1155, ERC2981) returns (bool) {
        return super.supportsInterface(interfaceId);
    }
}
