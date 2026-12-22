// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {RubiyGallery} from "../src/RubiyGallery.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

contract MockUSDC is ERC20 {
    constructor() ERC20("USD Coin", "USDC") {}
    function decimals() public pure override returns (uint8) { return 6; }
    function mint(address to, uint256 amount) external { _mint(to, amount); }
}

contract RubiyGalleryTest is Test {
    RubiyGallery g;
    uint256 signerKey = 0xA11CE;
    address signer;
    address owner = address(0x0123);
    address buyer = address(0xB0B);
    MockUSDC usdc;

    bytes32 constant DOMAIN_TYPEHASH = keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");

    function setUp() public {
        signer = vm.addr(signerKey);
        usdc = new MockUSDC();
        g = new RubiyGallery(unicode"Rubiy · Alte Meister", "RBY1", "https://rubiy.de/nft/alte-meister/", "https://rubiy.de/nft/alte-meister/contract.json", signer, owner, address(usdc));
    }

    function sale(uint256 key, address to, uint256 id, address currency, uint256 price, uint256 deadline) internal view returns (bytes memory) {
        bytes32 domain = keccak256(abi.encode(DOMAIN_TYPEHASH, keccak256("Rubiy Gallery"), keccak256("1"), block.chainid, address(g)));
        bytes32 structHash = keccak256(abi.encode(g.SALE_TYPEHASH(), to, id, currency, price, deadline));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(key, keccak256(abi.encodePacked("\x19\x01", domain, structHash)));
        return abi.encodePacked(r, s, v);
    }

    function test_buyWithEthMintsToBuyerAndPaysOwner() public {
        uint256 price = 0.05 ether;
        uint256 deadline = block.timestamp + 15 minutes;
        bytes memory sig = sale(signerKey, buyer, 4, address(0), price, deadline);
        vm.deal(buyer, 1 ether);
        vm.prank(buyer);
        vm.expectRevert(RubiyGallery.BadPayment.selector);
        g.buy{value: price - 1}(buyer, 4, address(0), price, deadline, sig);
        vm.prank(buyer);
        g.buy{value: price}(buyer, 4, address(0), price, deadline, sig);
        assertEq(g.balanceOf(buyer, 4), 1);
        assertEq(owner.balance, price);
        assertEq(address(g).balance, 0);
        vm.prank(buyer);
        vm.expectRevert(RubiyGallery.SoldOut.selector);
        g.buy{value: price}(buyer, 4, address(0), price, deadline, sig);
    }

    function test_buyWithUsdcMintsToBuyerAndPaysOwner() public {
        uint256 price = 1_500 * 1e6;
        uint256 deadline = block.timestamp + 15 minutes;
        bytes memory sig = sale(signerKey, buyer, 5, address(usdc), price, deadline);
        usdc.mint(buyer, price);
        vm.deal(buyer, 1 ether);
        vm.prank(buyer);
        usdc.approve(address(g), price);
        vm.prank(buyer);
        vm.expectRevert(RubiyGallery.BadPayment.selector);
        g.buy{value: 1}(buyer, 5, address(usdc), price, deadline, sig);
        vm.prank(buyer);
        g.buy(buyer, 5, address(usdc), price, deadline, sig);
        assertEq(g.balanceOf(buyer, 5), 1);
        assertEq(usdc.balanceOf(owner), price);
        assertEq(usdc.balanceOf(buyer), 0);
    }

    function test_buyRefusesWrongPriceOtherTokenAndLateVoucher() public {
        uint256 deadline = block.timestamp + 15 minutes;
        bytes memory sig = sale(signerKey, buyer, 6, address(0), 1 ether, deadline);
        vm.deal(buyer, 10 ether);
        vm.prank(buyer);
        vm.expectRevert(RubiyGallery.BadSignature.selector);
        g.buy{value: 0.5 ether}(buyer, 6, address(0), 0.5 ether, deadline, sig); // price changed by the buyer
        vm.prank(buyer);
        vm.expectRevert(RubiyGallery.BadPayment.selector);
        g.buy(buyer, 6, address(0xdead), 1 ether, deadline, sig); // a token other than USDC
        vm.warp(deadline + 1);
        vm.prank(buyer);
        vm.expectRevert(RubiyGallery.Expired.selector);
        g.buy{value: 1 ether}(buyer, 6, address(0), 1 ether, deadline, sig);
    }

    function test_anyoneMayPayButTheWorkGoesToTheVoucherWallet() public {
        uint256 price = 2 ether;
        uint256 deadline = block.timestamp + 15 minutes;
        bytes memory sig = sale(signerKey, buyer, 3, address(0), price, deadline);
        address payer = address(0xDEAD);
        vm.deal(payer, 5 ether);
        vm.prank(payer);
        g.buy{value: price}(buyer, 3, address(0), price, deadline, sig);
        assertEq(g.balanceOf(buyer, 3), 1);
        assertEq(g.balanceOf(payer, 3), 0);
        assertEq(owner.balance, price);
    }

    function test_rejectsWrongSignerAndChangedFields() public {
        uint256 price = 1 ether;
        uint256 deadline = block.timestamp + 15 minutes;
        bytes memory bad = sale(0xBAD, buyer, 1, address(0), price, deadline);
        bytes memory sig = sale(signerKey, buyer, 1, address(0), price, deadline);
        vm.deal(buyer, 10 ether);
        vm.startPrank(buyer);
        vm.expectRevert(RubiyGallery.BadSignature.selector);
        g.buy{value: price}(buyer, 1, address(0), price, deadline, bad);
        vm.expectRevert(RubiyGallery.BadSignature.selector);
        g.buy{value: price}(address(0xBEEF), 1, address(0), price, deadline, sig); // another wallet
        vm.expectRevert(RubiyGallery.BadSignature.selector);
        g.buy{value: price}(buyer, 2, address(0), price, deadline, sig); // another work
        vm.expectRevert(RubiyGallery.BadSignature.selector);
        g.buy(buyer, 1, address(usdc), price, deadline, sig); // another currency
        vm.expectRevert(RubiyGallery.BadSignature.selector);
        g.buy{value: price}(buyer, 1, address(0), price, deadline + 1 days, sig); // a later deadline
        vm.stopPrank();
        assertEq(g.totalSupply(1), 0);
    }

    function test_everyWorkExistsOnlyOnce() public {
        assertEq(g.MAX_SUPPLY(), 1);
        uint256 deadline = block.timestamp + 15 minutes;
        bytes memory first = sale(signerKey, buyer, 9, address(0), 1 ether, deadline);
        address other = address(0xC0FFEE);
        bytes memory second = sale(signerKey, other, 9, address(0), 3 ether, deadline);
        vm.deal(buyer, 1 ether);
        vm.deal(other, 3 ether);
        vm.prank(buyer);
        g.buy{value: 1 ether}(buyer, 9, address(0), 1 ether, deadline, first);
        assertEq(g.totalSupply(9), 1);
        assertEq(g.balanceOf(buyer, 9), 1);
        vm.prank(other);
        vm.expectRevert(RubiyGallery.SoldOut.selector);
        g.buy{value: 3 ether}(other, 9, address(0), 3 ether, deadline, second);
        assertEq(other.balance, 3 ether);
    }

    function test_resaleMovesTheWorkWithoutANewMint() public {
        uint256 deadline = block.timestamp + 15 minutes;
        bytes memory sig = sale(signerKey, buyer, 11, address(0), 1 ether, deadline);
        vm.deal(buyer, 1 ether);
        vm.prank(buyer);
        g.buy{value: 1 ether}(buyer, 11, address(0), 1 ether, deadline, sig);
        vm.prank(buyer);
        g.safeTransferFrom(buyer, address(0xCAFE), 11, 1, "");
        assertEq(g.balanceOf(address(0xCAFE), 11), 1);
        assertEq(g.totalSupply(11), 1);
    }

    function test_royaltyIsTwoAndAHalfPercentToOwnerAndRateCannotChange() public {
        (address r, uint256 amount) = g.royaltyInfo(5, 1 ether);
        assertEq(r, owner);
        assertEq(amount, 0.025 ether);
        vm.prank(owner);
        g.setRoyaltyReceiver(address(0x5555));
        (r, amount) = g.royaltyInfo(5, 1 ether);
        assertEq(r, address(0x5555));
        assertEq(amount, 0.025 ether);
    }

    function test_onlyOwnerAdmin() public {
        vm.expectRevert();
        g.setSigner(address(0x1));
        vm.expectRevert();
        g.setRoyaltyReceiver(address(0x1));
        vm.expectRevert();
        g.setURIs("a", "b");
        vm.prank(owner);
        g.setURIs("https://x/", "https://x/c.json");
        assertEq(g.uri(12), "https://x/12.json");
        assertEq(g.contractURI(), "https://x/c.json");
    }

    function test_metadataAndInterfaces() public view {
        assertEq(g.uri(1), "https://rubiy.de/nft/alte-meister/1.json");
        assertEq(g.name(), unicode"Rubiy · Alte Meister");
        assertEq(g.symbol(), "RBY1");
        assertTrue(g.supportsInterface(0xd9b67a26)); // ERC-1155
        assertTrue(g.supportsInterface(0x2a55205a)); // ERC-2981
        assertTrue(g.supportsInterface(0x01ffc9a7)); // ERC-165
    }

    function test_tokenZeroRejected() public {
        uint256 deadline = block.timestamp + 15 minutes;
        bytes memory sig = sale(signerKey, buyer, 0, address(0), 1 ether, deadline);
        vm.deal(buyer, 1 ether);
        vm.prank(buyer);
        vm.expectRevert(RubiyGallery.BadToken.selector);
        g.buy{value: 1 ether}(buyer, 0, address(0), 1 ether, deadline, sig);
    }
}
