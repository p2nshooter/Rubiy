// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ERC1155} from "@openzeppelin/contracts/token/ERC1155/ERC1155.sol";
import {ERC2981} from "@openzeppelin/contracts/token/common/ERC2981.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {Strings} from "@openzeppelin/contracts/utils/Strings.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

/// @title Rubiy Gallery — one contract per gallery hall of rubiy.de, one token id per artwork.
/// @notice Every artwork exists exactly once (1/1). Lazy mint: nothing is minted in advance; the buyer's own transaction
///         pays the price signed by rubiy.de, in ETH or USDC on Base, straight to the owner, and mints the work to the
///         buyer (the buyer pays the gas). There is no free mint. A work that exists can never be minted again. Resale
///         royalty: 10 % (ERC-2981), fixed forever.
contract RubiyGallery is ERC1155, ERC2981, Ownable, EIP712 {
    using SafeERC20 for IERC20;
    uint256 public constant MAX_SUPPLY = 1;
    uint96 public constant ROYALTY_BPS = 1_000;
    bytes32 public constant SALE_TYPEHASH = keccak256("Sale(address to,uint256 id,address currency,uint256 price,uint256 deadline)");
    /// @notice The only token accepted besides ETH (currency address 0): USDC on this chain.
    address public immutable usdc;

    string public name;
    string public symbol;
    string private _base;
    string private _contract;
    address public signer;

    mapping(uint256 id => uint256) public totalSupply;

    event Sold(address indexed to, uint256 indexed id, address currency, uint256 price);
    event SignerChanged(address signer);
    event RoyaltyReceiverChanged(address receiver);
    event BaseURIChanged(string base, string contractURI);

    error ZeroAddress();
    error Expired();
    error BadSignature();
    error SoldOut();
    error BadToken();
    error BadPayment();
    error PaymentFailed();

    constructor(string memory name_, string memory symbol_, string memory base_, string memory contract_, address signer_, address owner_, address usdc_)
        ERC1155("")
        Ownable(owner_)
        EIP712("Rubiy Gallery", "1")
    {
        if (signer_ == address(0) || usdc_ == address(0)) revert ZeroAddress();
        usdc = usdc_;
        name = name_;
        symbol = symbol_;
        _base = base_;
        _contract = contract_;
        signer = signer_;
        _setDefaultRoyalty(owner_, ROYALTY_BPS);
    }

    /// @notice Lazy mint: buy work `id` for `price` (wei for ETH when `currency` is 0, else USDC units) as signed by the
    ///         shop for `to` until `deadline`. The payment goes to the owner in the same transaction; the work is minted
    ///         to `to`. The caller pays the gas.
    function buy(address to, uint256 id, address currency, uint256 price, uint256 deadline, bytes calldata signature) external payable {
        if (block.timestamp > deadline) revert Expired();
        if (id == 0) revert BadToken();
        if (currency != address(0) && currency != usdc) revert BadPayment();
        bytes32 digest = _hashTypedDataV4(keccak256(abi.encode(SALE_TYPEHASH, to, id, currency, price, deadline)));
        if (ECDSA.recover(digest, signature) != signer) revert BadSignature();
        if (totalSupply[id] >= MAX_SUPPLY) revert SoldOut();
        unchecked {
            totalSupply[id] += 1;
        }
        if (currency == address(0)) {
            if (msg.value != price) revert BadPayment();
            (bool ok, ) = payable(owner()).call{value: price}("");
            if (!ok) revert PaymentFailed();
        } else {
            if (msg.value != 0) revert BadPayment();
            IERC20(currency).safeTransferFrom(msg.sender, owner(), price);
        }
        _mint(to, id, 1, "");
        emit Sold(to, id, currency, price);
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
